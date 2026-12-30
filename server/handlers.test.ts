import assert from "node:assert/strict";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { z } from "zod";
import {
  createFileConnectionStore,
  type TapdConnectionStore,
  type TapdSession,
} from "./connection-store.ts";
import { createTapdHandlers } from "./handlers.ts";

function createMemoryStore(initial: TapdSession | null = null): TapdConnectionStore {
  let session = initial;
  return {
    async get() {
      return session;
    },
    async set(next) {
      session = next;
    },
    async delete() {
      session = null;
    },
  };
}

const defaultSession: TapdSession = {
  id: "19",
  author: "test",
  token: "fixture-token",
};

test("handlers expose only read-only and status-transition TAPD operations", async (t) => {
  const projectId = "12345678";
  const id = "1010000000000000001";
  const story = { id, workspace_id: projectId, name: "Example story" };
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, options?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(options?.method, "GET");
    assert.equal(url.origin + url.pathname, "https://api.tapd.cn/stories");
    return Response.json({ status: 1, data: [{ Story: story }] });
  });

  const handlers = createTapdHandlers(createMemoryStore(defaultSession));
  for (const removed of [
    "items",
    "members",
    "create",
    "createStoryTask",
    "edit",
    "comment",
    "workspaces",
    "openWorkspace",
    "startWorkspace",
  ]) {
    assert.equal(removed in handlers, false, `Removed handler ${removed} should not exist`);
  }
  assert.equal(typeof handlers.statusOptions, "function");
  assert.equal(typeof handlers.statusChange, "function");

  const detail = z.json().parse(await handlers.item({ projectId, kind: "story", id })) as {
    ok: boolean;
    value: Record<string, unknown>;
  };
  assert.equal(detail.ok, true);
  assert.equal(detail.value.id, id);
  assert.equal(detail.value.title, story.name);
  assert.equal(Object.hasOwn(detail.value, "details"), false);
  assert.equal(Object.hasOwn(detail.value, "description"), false);
  handlers.clear();
});

test("item detail resolves parent story, release, and iteration names and caches them", async (t) => {
  const projectId = "12345678";
  const id = "1010000000000000099";
  const parentId = "1010000000000000011";
  const releaseId = "1112345678001000005";
  const iterationId = "1112345678001000008";
  const counts = { parent: 0, release: 0, iteration: 0 };

  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname === "/stories" && url.searchParams.get("id") === id) {
      return Response.json({
        status: 1,
        data: [
          {
            Story: {
              id,
              workspace_id: projectId,
              name: "Story with refs",
              parent_id: parentId,
              release_id: releaseId,
              iteration_id: iterationId,
            },
          },
        ],
      });
    }
    if (url.pathname === "/stories" && url.searchParams.get("id") === parentId) {
      counts.parent += 1;
      return Response.json({
        status: 1,
        data: [{ Story: { id: parentId, name: "Parent Epic Story" } }],
      });
    }
    if (url.pathname === "/releases") {
      counts.release += 1;
      assert.equal(url.searchParams.get("workspace_id"), projectId);
      assert.equal(url.searchParams.get("id"), releaseId);
      return Response.json({
        status: 1,
        data: [{ Release: { id: releaseId, name: "Release v2.5" } }],
      });
    }
    if (url.pathname === "/iterations") {
      counts.iteration += 1;
      assert.equal(url.searchParams.get("workspace_id"), projectId);
      assert.equal(url.searchParams.get("id"), iterationId);
      return Response.json({
        status: 1,
        data: [{ Iteration: { id: iterationId, name: "Sprint 2026-Q4" } }],
      });
    }
    assert.fail(`Unexpected route ${url.pathname}?${url.searchParams}`);
  });

  const handlers = createTapdHandlers(createMemoryStore(defaultSession));
  handlers.clear();

  const first = await handlers.item({ projectId, kind: "story", id });
  const second = await handlers.item({ projectId, kind: "story", id });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  if (first.ok && second.ok && first.value && second.value) {
    assert.equal(first.value.details?.relatedStoryName, "Parent Epic Story");
    assert.equal(first.value.details?.releaseId, releaseId);
    assert.equal(first.value.details?.releaseName, "Release v2.5");
    assert.equal(first.value.details?.iterationId, iterationId);
    assert.equal(first.value.details?.iterationName, "Sprint 2026-Q4");
    assert.equal(second.value.details?.relatedStoryName, "Parent Epic Story");
    assert.equal(second.value.details?.releaseName, "Release v2.5");
    assert.equal(second.value.details?.iterationName, "Sprint 2026-Q4");
  }
  assert.deepEqual(counts, { parent: 1, release: 1, iteration: 1 });
  handlers.clear();
});

test("storyTasks pages through read-only tasks linked to a TAPD requirement", async (t) => {
  const projectId = "12345678";
  const storyId = "1010000000000000001";
  const taskId = "1010000000000000042";
  const calls: URL[] = [];

  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const url = new URL(String(input));
    calls.push(url);
    const related = (id: string, name: string) => ({
      Task: { id, workspace_id: projectId, story_id: storyId, name },
    });
    const data =
      url.searchParams.get("page") === "1"
        ? Array.from({ length: 30 }, (_, index) => related(String(101 + index), `Task ${index + 1}`))
        : [related(taskId, "Verify the completed workflow")];
    return Response.json({ status: 1, data });
  });

  const handlers = createTapdHandlers(createMemoryStore(defaultSession));
  const first = await handlers.storyTasks({ projectId, storyId, page: 1 });
  const second = await handlers.storyTasks({ projectId, storyId, page: 2 });

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  if (first.ok && second.ok) {
    assert.equal(first.value.items.length, 30);
    assert.equal(first.value.hasMore, true);
    assert.equal(second.value.hasMore, false);
    assert.deepEqual(
      second.value.items.map(({ id, title }) => [id, title]),
      [[taskId, "Verify the completed workflow"]],
    );
  }
  assert.deepEqual(
    calls.map(({ pathname, searchParams }) => [
      pathname,
      searchParams.get("workspace_id"),
      searchParams.get("story_id"),
      searchParams.get("page"),
    ]),
    [
      ["/tasks", projectId, storyId, "1"],
      ["/tasks", projectId, storyId, "2"],
    ],
  );
  handlers.clear();
});

test("statusOptions and statusChange support workflow transitions with required extra fields and comments", async (t) => {
  const projectId = "12345678";
  const id = "1010000000000000055";
  const workitemTypeId = "1112345678001000001";
  let currentStatus = "status_1";
  const writes: Array<{ path: string; body: Record<string, string> }> = [];

  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, options?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname === "/stories" && options?.method === "GET") {
      return Response.json({
        status: 1,
        data: [
          {
            Story: {
              id,
              workspace_id: projectId,
              name: "Workflow story",
              status: currentStatus,
              workitem_type_id: workitemTypeId,
              owner: "alice;",
            },
          },
        ],
      });
    }
    if (url.pathname === "/workflows/status_map") {
      return Response.json({
        status: 1,
        data: { status_1: "新建", status_2: "设计中", status_3: "开发中" },
      });
    }
    if (url.pathname === "/workflows/all_transitions") {
      return Response.json({
        status: 1,
        data: [
          { StepPrevious: "status_1", StepNext: "status_2", Appendfield: [] },
          {
            StepPrevious: "status_1",
            StepNext: "status_3",
            Appendfield: [
              { DBModel: "Story", FieldName: "owner", Notnull: "yes", Sort: "1" },
              { DBModel: "Story", FieldName: "custom_field_one", Notnull: "yes", Sort: "2" },
              { DBModel: "Comment", FieldName: "description", Notnull: "no", Sort: "3" },
            ],
          },
        ],
      });
    }
    if (url.pathname === "/stories/get_fields_info") {
      return Response.json({
        status: 1,
        data: {
          owner: { name: "owner", label: "处理人", html_type: "user_chooser", options: [] },
          custom_field_one: {
            name: "custom_field_one",
            label: "评审结果",
            html_type: "select",
            options: { pass: "通过", reject: "打回" },
          },
        },
      });
    }
    if (url.pathname === "/workspaces/users") {
      return Response.json({
        status: 1,
        data: [
          { UserWorkspace: { user: "", name: "" } },
          { UserWorkspace: { user: "bob", name: null } },
          { UserWorkspace: { user: "alice", name: "Alice" } },
        ],
      });
    }
    if (url.pathname === "/stories" && options?.method === "POST") {
      const body = Object.fromEntries(options.body as unknown as URLSearchParams);
      writes.push({ path: url.pathname, body });
      currentStatus = body.status;
      return Response.json({ status: 1, data: { Story: { id, workspace_id: projectId } } });
    }
    if (url.pathname === "/comments" && options?.method === "POST") {
      writes.push({
        path: url.pathname,
        body: Object.fromEntries(options.body as unknown as URLSearchParams),
      });
      return Response.json({ status: 1, data: { Comment: { id: "9001" } } });
    }
    assert.fail(`Unexpected route ${options?.method} ${url.pathname}`);
  });

  const handlers = createTapdHandlers(createMemoryStore(defaultSession));
  handlers.clear();

  const menu = await handlers.statusOptions({ projectId, kind: "story", id });
  assert.equal(menu.ok, true);
  if (menu.ok) {
    assert.equal(menu.value.current, "status_1");
    assert.equal(menu.value.currentLabel, "新建");
    assert.deepEqual(menu.value.members, [
      { nick: "alice", name: "Alice" },
      { nick: "bob", name: "" },
    ]);
    assert.deepEqual(menu.value.options, [
      { id: "status_2", label: "设计中", fields: [] },
      {
        id: "status_3",
        label: "开发中",
        fields: [
          {
            name: "owner",
            label: "处理人",
            required: true,
            inputKind: "user",
            defaultValue: "alice;",
          },
          {
            name: "custom_field_one",
            label: "评审结果",
            required: true,
            inputKind: "select",
            options: [
              { value: "pass", label: "通过" },
              { value: "reject", label: "打回" },
            ],
          },
          {
            name: "comment",
            label: "流转评论",
            required: false,
            inputKind: "textarea",
            isComment: true,
          },
        ],
      },
    ]);
  }

  const missingRequired = await handlers.statusChange({
    projectId,
    kind: "story",
    id,
    expectedStatus: "status_1",
    status: "status_3",
    fields: { owner: "alice" },
  });
  assert.deepEqual(missingRequired, { ok: false, code: "invalid" });

  const updated = await handlers.statusChange({
    projectId,
    kind: "story",
    id,
    expectedStatus: "status_1",
    status: "status_3",
    fields: { owner: "alice", custom_field_one: "pass" },
    comment: "开始开发",
  });
  assert.equal(updated.ok, true);
  if (updated.ok) {
    assert.equal(updated.value.status, "status_3");
    assert.equal(updated.value.statusLabel, "开发中");
  }
  assert.deepEqual(writes, [
    {
      path: "/stories",
      body: {
        workspace_id: projectId,
        id,
        status: "status_3",
        current_user: "test",
        owner: "alice",
        custom_field_one: "pass",
      },
    },
    {
      path: "/comments",
      body: {
        workspace_id: projectId,
        entry_id: id,
        entry_type: "stories",
        author: "test",
        description: "<p>开始开发</p>",
      },
    },
  ]);
  handlers.clear();
});

test("todoList preserves project, category, filtering, sorting, board items, and attachment search", async (t) => {
  const projectId = "12345678";
  const otherProjectId = "87654321";
  const id = "1010000000000000001";
  const boardId = "1010000000000000002";
  const categoryId = "1010000000000000003";
  const secondCardId = "1010000000000000004";
  const boardCard = {
    id,
    workspace_id: projectId,
    name: "Board card",
    owner: "another;test;",
    b_board_id: boardId,
    status: "open",
    description: "Example description",
    modified: "2026-06-15T10:30:00+08:00",
  };

  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, options?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://api.tapd.cn");
    const headers = options?.headers as Record<string, string>;
    assert.equal(headers.Authorization, "Bearer fixture-token");
    const query = url.searchParams;
    if (url.pathname !== "/workspaces/user_participant_projects") {
      assert.equal(query.get("workspace_id"), projectId);
    }
    let data: unknown;
    switch (url.pathname) {
      case "/workspaces/user_participant_projects":
        data = [{ Workspace: { id: projectId, name: "Test project" } }];
        break;
      case "/user_oauth/get_user_todo_story":
        data = [
          {
            Story: {
              id,
              workspace_id: projectId,
              name: "Functional requirement",
              workitem_type_id: categoryId,
              status: "planning",
              due: "2026-12-01 00:00:00",
              priority: "4",
              modified: "2026-01-01 00:00:00",
            },
          },
          ...Array.from({ length: 28 }, (_, offset) => ({
            Story: {
              id: String(1010000000000000100n + BigInt(offset)),
              workspace_id: projectId,
              name: `Requirement ${String(offset).padStart(2, "0")}`,
              status: "planning",
              v_status: "规划中",
              priority_label: "High",
              modified: ["2025-12-31 23:59:59", "2027-01-01", "2026-12-31 23:59:59"][offset],
            },
          })),
        ];
        break;
      case "/stories":
        assert.equal(query.get("with_v_status"), "1");
        data = [{ Story: { id, status: "planning", v_status: "规划中", priority_label: "Urgent" } }];
        break;
      case "/workitem_types":
        assert.equal(query.get("id"), categoryId);
        data = [{ WorkitemType: { id: categoryId, english_name: "FUNC" } }];
        break;
      case "/user_oauth/get_user_todo_bug":
        assert.equal(query.get("page"), "1");
        data = [
          { Bug: { id, project_id: projectId, title: "Bug", deadline: "2026-12-02" } },
          { Bug: { id: secondCardId, project_id: otherProjectId, title: "Outside requested project" } },
        ];
        break;
      case "/bugs":
        data = [{ Bug: { id, v_status: "待验证" } }];
        break;
      case "/user_oauth/get_user_todo_task":
        data = [];
        break;
      case "/board_cards":
        if (query.get("id")) {
          assert.equal(query.get("id"), id);
          data = [{ BoardCard: boardCard }];
        } else {
          assert.equal(query.get("owner"), "USER_OR<test>");
          assert.equal(query.get("status"), "open");
          data = [
            { BoardCard: boardCard },
            { BoardCard: { ...boardCard, id: secondCardId, owner: "testing;" } },
          ];
        }
        break;
      default:
        assert.fail(`Unexpected route ${url.pathname}`);
    }
    return Response.json({ status: 1, data });
  });

  const handlers = createTapdHandlers(createMemoryStore(defaultSession));
  const pending = await handlers.todoList({ order: "due", page: 1 });
  assert.equal(pending.ok, true);
  if (!pending.ok) return;
  assert.equal(pending.value.progress.loading, true);

  let snapshot = pending.value;
  for (let attempt = 0; snapshot.progress.loading && attempt < 30; attempt++) {
    await setImmediate();
    const next = await handlers.todoList({ order: "due", page: 1 });
    assert.equal(next.ok, true);
    if (next.ok) snapshot = next.value;
  }

  assert.deepEqual(snapshot.progress, { loading: false, finished: 1, total: 1 });
  assert.equal(snapshot.failures, 1);
  assert.equal(snapshot.count, 31);
  assert.equal(snapshot.items.length, 30);
  assert.equal(snapshot.hasMore, true);

  const lastPage = await handlers.todoList({ order: "due", page: 2 });
  assert.equal(lastPage.ok, true);
  if (lastPage.ok) {
    assert.equal(lastPage.value.items.length, 1);
    assert.equal(lastPage.value.hasMore, false);
  }
  assert.deepEqual(snapshot.items[0], {
    id,
    title: "Functional requirement",
    status: "planning",
    statusLabel: "规划中",
    priority: "Urgent",
    modified: "2026-01-01 00:00:00",
    due: "2026-12-01",
    typeLabel: "FUNC",
    kind: "story",
    project: { id: projectId, name: "Test project" },
  });

  const updatedThisYear = await handlers.todoList({ updatedYear: 2026, order: "updated", page: 1 });
  assert.equal(updatedThisYear.ok, true);
  if (updatedThisYear.ok) {
    assert.equal(updatedThisYear.value.count, 3);
    assert.deepEqual(
      updatedThisYear.value.items.map(({ title }) => title),
      ["Requirement 02", "Board card", "Functional requirement"],
    );
    assert.equal(updatedThisYear.value.hasMore, false);
  }

  const byQuery = await handlers.todoList({ query: `TAPD-B${id}`, order: "due", page: 1 });
  assert.equal(byQuery.ok, true);
  if (byQuery.ok) {
    assert.equal(byQuery.value.count, 1);
    assert.equal(byQuery.value.items[0].kind, "bug");
  }

  const attachmentSearch = await handlers.searchAttachment({ query: "Functional" });
  assert.equal(attachmentSearch.items.length, 1);
  assert.equal(attachmentSearch.items[0].identifier, `TAPD-R${id}`);

  const earlierYear = await handlers.todoList({
    updatedYear: 2025,
    type: "STORY",
    projectId,
    order: "due",
    page: 1,
  });
  assert.equal(earlierYear.ok, true);
  if (earlierYear.ok) {
    assert.deepEqual(
      earlierYear.value.items.map(({ title }) => title),
      ["Requirement 00"],
    );
  }

  const bug = await handlers.todoList({ type: "BUG", order: "due", page: 1 });
  assert.equal(bug.ok, true);
  if (bug.ok) {
    assert.equal(bug.value.items.length, 1);
    assert.equal(bug.value.items[0].due, "2026-12-02");
  }

  const board = await handlers.todoList({ type: "ITEM", projectId, order: "due", page: 1 });
  assert.equal(board.ok, true);
  if (board.ok) {
    assert.deepEqual(
      board.value.items.map(({ id: itemId, typeLabel }) => ({ id: itemId, typeLabel })),
      [{ id, typeLabel: "ITEM" }],
    );
  }

  const detail = await handlers.boardItem({ projectId, id });
  assert.equal(detail.ok, true);
  if (detail.ok && detail.value) {
    assert.equal(detail.value.id, id);
    assert.equal(detail.value.description, "Example description");
    assert.equal(
      detail.value.url,
      `https://www.tapd.cn/${projectId}/board/card_detail_preview/${boardId}/${id}`,
    );
  }
  handlers.clear();
});

test("imagePreview downloads in bounded chunks without forwarding token and blocks invalid sources", async (t) => {
  const projectId = "12345678";
  const imagePath = "/tfl/captures/example.png";
  const signedUrl = "https://file.tapd.cn/attachments/tmp_download/example";
  const png = Buffer.alloc(1_200_000);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(png);

  const fetchMock = t.mock.method(
    globalThis,
    "fetch",
    async (input: string | URL | Request, options?: RequestInit) => {
      const url = new URL(String(input));
      if (url.host === "api.tapd.cn") {
        assert.equal(url.pathname, "/files/get_image");
        assert.equal(url.searchParams.get("workspace_id"), projectId);
        assert.equal(url.searchParams.get("image_path"), imagePath);
        const headers = options?.headers as Record<string, string>;
        assert.equal(headers.Authorization, "Bearer fixture-token");
        return Response.json({
          status: 1,
          data: { Attachment: { workspace_id: Number(projectId), download_url: signedUrl } },
        });
      }
      assert.equal(url.href, signedUrl);
      assert.equal(options?.headers, undefined);
      assert.equal(options?.redirect, "error");
      return new Response(png);
    },
  );

  const handlers = createTapdHandlers(createMemoryStore(defaultSession));
  let response = await handlers.imagePreview({ projectId, imagePath });
  const parts: string[] = [];
  for (;;) {
    assert.equal(response.ok, true);
    if (!response.ok) break;
    assert.equal(response.value.mime, "image/png");
    parts.push(response.value.base64);
    if (!response.value.next) break;
    response = await handlers.imagePreviewChunk(response.value.next);
  }
  assert.ok(parts.length > 1);
  assert.deepEqual(Buffer.from(parts.join(""), "base64"), png);
  assert.equal(fetchMock.mock.callCount(), 2);

  let downloadUrl = "https://example.com/remote";
  fetchMock.mock.mockImplementation(async (input: string | URL | Request) => {
    if (new URL(String(input)).host === "api.tapd.cn") {
      return Response.json({
        status: 1,
        data: { Attachment: { workspace_id: projectId, download_url: downloadUrl } },
      });
    }
    return new Response("<!doctype html>sign in", { headers: { "content-type": "image/png" } });
  });

  const invalid = { ok: false, code: "invalid" };
  assert.deepEqual(
    await handlers.imagePreview({
      projectId,
      imagePath: "https://example.com/tfl/captures/example.png",
    }),
    invalid,
  );
  assert.deepEqual(await handlers.imagePreview({ projectId, imagePath }), invalid);
  downloadUrl = signedUrl;
  assert.deepEqual(await handlers.imagePreview({ projectId, imagePath }), invalid);
  handlers.clear();
});

test("connect, disconnect, and unauthenticated searchAttachment work cleanly", async (t) => {
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname === "/users/info") {
      return Response.json({ status: 1, data: { id: "88", nick: "alice" } });
    }
    assert.fail(`Unexpected route ${url.pathname}`);
  });

  const store = createMemoryStore(null);
  const handlers = createTapdHandlers(store);

  assert.deepEqual(await handlers.connection(), { account: null });
  assert.deepEqual(await handlers.searchAttachment({ query: "abc" }), { items: [] });
  assert.deepEqual(await handlers.projects(), { ok: false, code: "credentials" });

  assert.deepEqual(await handlers.connect({ token: "bad token with spaces" }), {
    ok: false,
    code: "invalid",
  });

  const connected = await handlers.connect({ token: "valid-token-123" });
  assert.deepEqual(connected, { ok: true, value: { id: "88", name: "alice" } });
  assert.deepEqual(await handlers.connection(), { account: { id: "88", name: "alice" } });

  assert.deepEqual(await handlers.disconnect(), { ok: true });
  assert.deepEqual(await handlers.connection(), { account: null });
  handlers.clear();
});

test("createFileConnectionStore persists with 0600 mode, handles corrupt JSON, and deletes", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "tapd-store-test-"));
  try {
    const store = createFileConnectionStore(dir);
    assert.equal(await store.get(), null);

    await store.set({ id: "42", author: "bob", token: "secret-tok" });
    assert.deepEqual(await store.get(), { id: "42", author: "bob", token: "secret-tok" });

    if (process.platform !== "win32") {
      const info = await stat(path.join(dir, "tapd-connection.json"));
      assert.equal(info.mode & 0o777, 0o600);
    }

    await writeFile(path.join(dir, "tapd-connection.json"), "{broken json", "utf8");
    assert.equal(await store.get(), null);

    await store.delete();
    assert.equal(await store.get(), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("todoList reports updatedAt, projectCounts, failedProjects, and retries cached scan errors automatically", async (t) => {
  const projectA = "12345678";
  const projectB = "23456789";
  let shouldFailProjects = true;

  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname === "/workspaces/user_participant_projects") {
      if (shouldFailProjects) {
        return new Response("error", { status: 500 });
      }
      return Response.json({
        status: 1,
        data: [
          { Workspace: { id: projectA, name: "Alpha" } },
          { Workspace: { id: projectB, name: "Beta" } },
        ],
      });
    }
    const workspaceId = url.searchParams.get("workspace_id");
    if (url.pathname === "/user_oauth/get_user_todo_story" && workspaceId === projectA) {
      return Response.json({
        status: 1,
        data: [{ Story: { id: "901", workspace_id: projectA, name: "Alpha story", status: "planning" } }],
      });
    }
    if (url.pathname === "/user_oauth/get_user_todo_bug" && workspaceId === projectB) {
      return new Response("boom", { status: 500 });
    }
    return Response.json({ status: 1, data: [] });
  });

  const handlers = createTapdHandlers(createMemoryStore(defaultSession));
  handlers.clear();

  // First scan fails on projects list
  await handlers.todoList({ order: "due", page: 1 });
  let firstError: { ok: boolean; code?: string } = { ok: true };
  for (let i = 0; i < 30; i++) {
    await setImmediate();
    const res = await handlers.todoList({ order: "due", page: 1 });
    if (!res.ok) {
      firstError = res;
      break;
    }
  }
  assert.deepEqual(firstError, { ok: false, code: "unavailable" });

  // Recovery works automatically without explicit refresh: true
  shouldFailProjects = false;
  let snapshot = await handlers.todoList({ order: "due", page: 1 });
  for (let i = 0; i < 40 && snapshot.ok && snapshot.value.progress.loading; i++) {
    await setImmediate();
    snapshot = await handlers.todoList({ order: "due", page: 1 });
  }
  assert.equal(snapshot.ok, true);
  if (snapshot.ok) {
    assert.equal(typeof snapshot.value.updatedAt, "number");
    assert.deepEqual(snapshot.value.projectCounts, { [projectA]: 1 });
    assert.deepEqual(snapshot.value.failedProjects, [{ id: projectB, name: "Beta" }]);
  }
  handlers.clear();
});

test("statusChange patches todoList cache in place without rescanning", async (t) => {
  const projectId = "12345678";
  const id = "1010000000000000777";
  let status = "open";
  let todoListFetches = 0;

  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, options?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname === "/workspaces/user_participant_projects") {
      return Response.json({ status: 1, data: [{ Workspace: { id: projectId, name: "Proj" } }] });
    }
    if (url.pathname === "/user_oauth/get_user_todo_task") {
      todoListFetches += 1;
      return Response.json({
        status: 1,
        data: [{ Task: { id, workspace_id: projectId, name: "Patch me", status } }],
      });
    }
    if (url.pathname === "/tasks" && options?.method === "GET") {
      return Response.json({
        status: 1,
        data: [{ Task: { id, workspace_id: projectId, name: "Patch me", status } }],
      });
    }
    if (url.pathname === "/tasks/get_fields_info") {
      return Response.json({
        status: 1,
        data: { status: { options: { open: "未开始", progressing: "进行中", done: "已完成" } } },
      });
    }
    if (url.pathname === "/tasks" && options?.method === "POST") {
      status = (options.body as unknown as URLSearchParams).get("status") ?? status;
      return Response.json({ status: 1, data: { Task: { id, workspace_id: projectId } } });
    }
    return Response.json({ status: 1, data: [] });
  });

  const handlers = createTapdHandlers(createMemoryStore(defaultSession));
  handlers.clear();

  let snap = await handlers.todoList({ order: "due", page: 1 });
  for (let i = 0; i < 30 && snap.ok && snap.value.progress.loading; i++) {
    await setImmediate();
    snap = await handlers.todoList({ order: "due", page: 1 });
  }
  assert.equal(todoListFetches, 1);

  const changed = await handlers.statusChange({
    projectId,
    kind: "task",
    id,
    expectedStatus: "open",
    status: "done",
  });
  assert.equal(changed.ok, true);

  const after = await handlers.todoList({ order: "due", page: 1 });
  assert.equal(todoListFetches, 1);
  assert.equal(after.ok, true);
  if (after.ok) {
    assert.equal(after.value.items[0].status, "done");
    assert.equal(after.value.items[0].statusLabel, "已完成");
  }
  handlers.clear();
});

test("resolveObject checks cache first, probes across projects when absent, and validates input", async (t) => {
  const projectA = "12345678";
  const projectB = "23456789";
  const cachedStoryId = "1010000000000000801";
  const remoteBugId = "1010000000000000802";
  let probeCalls = 0;

  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname === "/workspaces/user_participant_projects") {
      return Response.json({
        status: 1,
        data: [
          { Workspace: { id: projectA, name: "Alpha" } },
          { Workspace: { id: projectB, name: "Beta" } },
        ],
      });
    }
    if (url.pathname === "/user_oauth/get_user_todo_story" && url.searchParams.get("workspace_id") === projectA) {
      return Response.json({
        status: 1,
        data: [{ Story: { id: cachedStoryId, workspace_id: projectA, name: "Cached story", status: "open" } }],
      });
    }
    if (url.pathname === "/bugs" && url.searchParams.get("id") === remoteBugId) {
      probeCalls += 1;
      const ws = url.searchParams.get("workspace_id");
      if (ws === projectB) {
        return Response.json({
          status: 1,
          data: [{ Bug: { id: remoteBugId, workspace_id: projectB } }],
        });
      }
      return Response.json({ status: 1, data: [] });
    }
    if (url.pathname === "/bugs" && url.searchParams.get("id") === "999999999") {
      return Response.json({ status: 1, data: [] });
    }
    return Response.json({ status: 1, data: [] });
  });

  const handlers = createTapdHandlers(createMemoryStore(defaultSession));
  handlers.clear();

  assert.deepEqual(await handlers.resolveObject({ objectId: "not-valid" }), {
    ok: false,
    code: "invalid",
  });

  const fromCache = await handlers.resolveObject({ objectId: `TAPD-R${cachedStoryId}` });
  assert.deepEqual(fromCache, {
    ok: true,
    value: {
      project: { id: projectA, name: "Alpha" },
      kind: "story",
      id: cachedStoryId,
      typeLabel: "STORY",
    },
  });
  assert.equal(probeCalls, 0);

  const fromProbe = await handlers.resolveObject({ objectId: `tapd-b${remoteBugId}` });
  assert.deepEqual(fromProbe, {
    ok: true,
    value: {
      project: { id: projectB, name: "Beta" },
      kind: "bug",
      id: remoteBugId,
    },
  });
  const countAfterFirstProbe = probeCalls;
  assert.ok(countAfterFirstProbe >= 1);

  const fromProbeCache = await handlers.resolveObject({ objectId: `TAPD-B${remoteBugId}` });
  assert.equal(fromProbeCache.ok, true);
  assert.equal(probeCalls, countAfterFirstProbe);

  const missing = await handlers.resolveObject({ objectId: "TAPD-B999999999" });
  assert.deepEqual(missing, { ok: true, value: null });
  handlers.clear();
});

test("verifyConnection returns account with projectCount when connected and credentials error when disconnected", async (t) => {
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname === "/users/info") {
      return Response.json({ status: 1, data: { id: "19", nick: "test" } });
    }
    if (url.pathname === "/workspaces/user_participant_projects") {
      return Response.json({
        status: 1,
        data: [
          { Workspace: { id: "101", name: "One" } },
          { Workspace: { id: "102", name: "Two" } },
        ],
      });
    }
    assert.fail(`Unexpected route ${url.pathname}`);
  });

  const disconnected = createTapdHandlers(createMemoryStore(null));
  assert.deepEqual(await disconnected.verifyConnection(), { ok: false, code: "credentials" });

  const connected = createTapdHandlers(createMemoryStore(defaultSession));
  assert.deepEqual(await connected.verifyConnection(), {
    ok: true,
    value: {
      account: { id: "19", name: "test" },
      projectCount: 2,
    },
  });
  connected.clear();
});
