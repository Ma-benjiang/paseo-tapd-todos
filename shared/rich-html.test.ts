import assert from "node:assert/strict";
import { test } from "node:test";
import { htmlToPlainText, parseRichHtml } from "./rich-html.ts";
import {
  dueDateState,
  formatAttachmentSnapshot,
  formatDateOffset,
  formatObjectId,
  formatRelativeTime,
  kindMeta,
  parseObjectIdFilter,
  priorityTone,
  resolveKindLabel,
  safeExternalUrl,
  shortModifiedLabel,
  statusText,
} from "./tapd-helpers.ts";

test("parseRichHtml strips dangerous tags, decodes entities, and preserves formatting", () => {
  const html = [
    '<script>alert("xss")</script>',
    "<style>.hidden{display:none}</style>",
    "<svg><script>bad()</script><path d='M0 0'/></svg>",
    "<h1>Main Title</h1>",
    '<p>Hello &amp; <strong>bold</strong> <em>italic</em> <a href="https://example.com/a">link</a> <a href="javascript:alert(1)">bad</a></p>',
    "<pre>const x = 1 &lt; 2;</pre>",
    "<blockquote><p>Quoted text</p></blockquote>",
    "<ul><li>First</li><li>Second</li></ul>",
    "<table><thead><tr><th>Col A</th><th>Col B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>",
  ].join("");

  const blocks = parseRichHtml(html, "https://www.tapd.cn/tapd_fe/12345678/story/detail/1", "12345678");
  assert.deepEqual(
    blocks.map((block) => block.type),
    ["heading", "paragraph", "code", "blockquote", "list", "table"],
  );
  assert.equal(blocks[0].type === "heading" ? blocks[0].level : null, 4);
  const linkInline =
    blocks[1].type === "paragraph"
      ? blocks[1].inlines.find((item) => item.type === "text" && item.text === "link")
      : undefined;
  assert.equal(linkInline?.type === "text" ? linkInline.style.href : null, "https://example.com/a");
  const badLinkInline =
    blocks[1].type === "paragraph"
      ? blocks[1].inlines.find((item) => item.type === "text" && item.text.includes("bad"))
      : undefined;
  assert.ok(badLinkInline && badLinkInline.type === "text");
  assert.equal(badLinkInline.style.href, undefined);
  assert.equal(blocks[2].type === "code" ? blocks[2].text : "", "const x = 1 < 2;");
  assert.equal(blocks[4].type === "list" ? blocks[4].items.length : 0, 2);
  assert.equal(blocks[5].type === "table" ? blocks[5].rows.length : 0, 2);

  const plain = htmlToPlainText(html);
  assert.ok(!plain.includes("alert"));
  assert.ok(!plain.includes("display:none"));
  assert.ok(plain.includes("Main Title"));
  assert.ok(plain.includes("Hello & bold italic link bad"));
});

test("parseRichHtml extracts TAPD /tfl/ images, raster data URIs, and falls back safely", () => {
  const html = [
    '<p><img alt="Shot" data-src="/tfl/captures/example.png" src="https://example.com/ignore.png" /></p>',
    '<p><img alt="Inline" src="data:image/png;base64,AAAA" /></p>',
    '<p><img alt="External" src="https://example.com/photo.png" /></p>',
    '<p><img alt="SvgBlocked" src="data:image/svg+xml;base64,AAAA" /></p>',
  ].join("");

  const blocks = parseRichHtml(
    html,
    "https://www.tapd.cn/tapd_fe/12345678/story/detail/1",
    "12345678",
  );
  assert.equal(blocks.length, 4);

  assert.equal(blocks[0].type, "image");
  assert.equal(
    blocks[0].type === "image" ? blocks[0].tapdImageUrl : undefined,
    "https://www.tapd.cn/tfl/captures/example.png",
  );

  assert.equal(blocks[1].type, "image");
  assert.equal(
    blocks[1].type === "image" ? blocks[1].embeddedDataUri : undefined,
    "data:image/png;base64,AAAA",
  );

  assert.equal(blocks[2].type, "paragraph");
  assert.deepEqual(blocks[2].type === "paragraph" ? blocks[2].inlines : [], [
    { type: "text", text: "External", style: { href: "https://example.com/photo.png" } },
  ]);

  assert.equal(blocks[3].type, "paragraph");
  assert.deepEqual(blocks[3].type === "paragraph" ? blocks[3].inlines : [], [
    {
      type: "text",
      text: "SvgBlocked",
      style: { href: "https://www.tapd.cn/tapd_fe/12345678/story/detail/1" },
    },
  ]);
});

test("parseRichHtml handles plain text newlines and empty input", () => {
  assert.deepEqual(parseRichHtml(""), []);
  assert.deepEqual(parseRichHtml("   "), []);

  const plainBlocks = parseRichHtml("line 1\r\nline 2 &amp; 3");
  assert.deepEqual(plainBlocks, [
    {
      type: "paragraph",
      inlines: [
        { type: "text", text: "line 1", style: {} },
        { type: "break" },
        { type: "text", text: "line 2 & 3", style: {} },
      ],
    },
  ]);
});

test("helpers format object IDs, statuses, URLs, and attachment snapshots", () => {
  assert.equal(formatObjectId("story", "123"), "TAPD-R123");
  assert.equal(formatObjectId("bug", "456"), "TAPD-B456");
  assert.equal(formatObjectId("task", "789"), "TAPD-T789");
  assert.equal(formatObjectId("board", "101"), "TAPD-101");

  assert.deepEqual(parseObjectIdFilter("TAPD-R123"), { kind: "story", id: "123" });
  assert.deepEqual(parseObjectIdFilter("tapd-b456"), { kind: "bug", id: "456" });
  assert.deepEqual(parseObjectIdFilter("TAPD-789"), { kind: undefined, id: "789" });
  assert.equal(parseObjectIdFilter("not-an-id"), null);

  assert.equal(resolveKindLabel("story", "FUNC"), "FUNC");
  assert.equal(resolveKindLabel("story", "STORY"), "需求");
  assert.equal(resolveKindLabel("story", "TASK"), "任务");

  assert.equal(statusText("task", { status: "progressing" }), "进行中");
  assert.equal(statusText("board", { status: "open" }), "未完成");
  assert.equal(statusText("story", { status: "planning", statusLabel: "规划中" }), "规划中");

  assert.equal(
    safeExternalUrl("/tapd_fe/123/story/detail/456", "https://www.tapd.cn/tapd_fe/123/bug/detail/1"),
    "https://www.tapd.cn/tapd_fe/123/story/detail/456",
  );
  assert.equal(safeExternalUrl("javascript:alert(1)"), null);
  assert.equal(safeExternalUrl("https://user:pass@example.com"), null);

  const snapshot = formatAttachmentSnapshot({
    id: "1010000000000000001",
    title: "Support SSO",
    status: "planning",
    statusLabel: "规划中",
    priority: "High",
    modified: "2026-12-01 10:00:00",
    due: "2026-12-15",
    typeLabel: "STORY",
    kind: "story",
    project: { id: "12345678", name: "Platform" },
  });
  assert.equal(snapshot.identifier, "TAPD-R1010000000000000001");
  assert.equal(snapshot.resourceType, "tapd.story");
  assert.ok(snapshot.text.includes("TAPD-R1010000000000000001 Support SSO"));
  assert.ok(snapshot.text.includes("Platform"));
  assert.ok(snapshot.text.includes("规划中"));
});

test("parseRichHtml preserves enclosing link on linked TAPD image, handles section/figure blocks, and auto-linkifies plain URLs", () => {
  const html =
    '<section><figure><a href="https://example.com/spec"><img alt="Spec" data-src="/tfl/captures/spec.png" /></a><figcaption>Caption</figcaption></figure></section>';
  const blocks = parseRichHtml(
    html,
    "https://www.tapd.cn/tapd_fe/12345678/story/detail/1",
    "12345678",
  );
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].type, "image");
  if (blocks[0].type === "image") {
    assert.equal(blocks[0].href, "https://example.com/spec");
    assert.equal(blocks[0].tapdImageUrl, "https://www.tapd.cn/tfl/captures/spec.png");
  }
  assert.equal(blocks[1].type, "paragraph");

  const plain = parseRichHtml("See https://example.com/docs/v1，and ftp://ignored.example/x.");
  assert.equal(plain.length, 1);
  assert.equal(plain[0].type, "paragraph");
  if (plain[0].type === "paragraph") {
    const linkItem = plain[0].inlines.find(
      (item) => item.type === "text" && item.text === "https://example.com/docs/v1",
    );
    assert.ok(linkItem && linkItem.type === "text");
    assert.equal(linkItem.style.href, "https://example.com/docs/v1");
    const nonHttp = plain[0].inlines.find(
      (item) => item.type === "text" && item.text.includes("ftp://"),
    );
    assert.ok(nonHttp && nonHttp.type === "text");
    assert.equal(nonHttp.style.href, undefined);
  }
});

test("display helpers compute kind meta, priority tones, due states, dates, and relative times", () => {
  assert.equal(kindMeta("story").icon, "Bookmark");
  assert.equal(kindMeta("bug").tone, "bad");
  assert.equal(kindMeta("task").icon, "CheckSquare");
  assert.equal(kindMeta("board").tone, "muted");

  assert.equal(priorityTone("Urgent"), "bad");
  assert.equal(priorityTone("高"), "warn");
  assert.equal(priorityTone("Middle"), "accent");
  assert.equal(priorityTone("Low"), "muted");

  assert.equal(formatDateOffset(3, new Date(2026, 11, 28)), "2026-12-31");
  assert.equal(dueDateState("2026-12-09", "2026-12-10"), "overdue");
  assert.equal(dueDateState("2026-12-12", "2026-12-10"), "soon");
  assert.equal(dueDateState("2026-12-20", "2026-12-10"), "normal");
  assert.equal(dueDateState("1970-01-01", "2026-12-10"), null);

  const now = Date.parse("2026-12-30T12:00:00Z");
  assert.equal(formatRelativeTime(now - 10_000, now), "刚刚");
  assert.equal(formatRelativeTime(now - 5 * 60_000, now), "5 分钟前");
  assert.equal(formatRelativeTime(now - 3 * 3600_000, now), "3 小时前");
  assert.equal(formatRelativeTime(now - 2 * 86_400_000, now), "2 天前");
  assert.equal(shortModifiedLabel("2026-11-05 10:00:00", now), "11-05");
  assert.equal(shortModifiedLabel("2025-11-05 10:00:00", now), "2025-11-05");
});
