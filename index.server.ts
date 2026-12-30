import type { PluginServerContext } from "@getpaseo/plugin/server";
import { createFileConnectionStore } from "./server/connection-store.ts";
import { createTapdHandlers } from "./server/handlers.ts";
import {
  boardItemRpc,
  commentsRpc,
  connectRpc,
  connectionRpc,
  disconnectRpc,
  imagePreviewChunkRpc,
  imagePreviewRpc,
  itemRpc,
  projectsRpc,
  resolveObjectRpc,
  searchAttachmentRpc,
  statusChangeRpc,
  statusOptionsRpc,
  storyTasksRpc,
  todoListRpc,
  verifyConnectionRpc,
} from "./shared/tapd-contracts.ts";

export default function contribute(server: PluginServerContext) {
  const store = createFileConnectionStore(server.dataDir);
  const handlers = createTapdHandlers(store);

  server.handle(connectionRpc, () => handlers.connection());
  server.handle(connectRpc, (input) => handlers.connect(input));
  server.handle(disconnectRpc, () => handlers.disconnect());
  server.handle(projectsRpc, () => handlers.projects());
  server.handle(todoListRpc, (input) => handlers.todoList(input));
  server.handle(itemRpc, (input) => handlers.item(input));
  server.handle(boardItemRpc, (input) => handlers.boardItem(input));
  server.handle(storyTasksRpc, (input) => handlers.storyTasks(input));
  server.handle(statusOptionsRpc, (input) => handlers.statusOptions(input));
  server.handle(statusChangeRpc, (input) => handlers.statusChange(input));
  server.handle(commentsRpc, (input) => handlers.comments(input));
  server.handle(imagePreviewRpc, (input) => handlers.imagePreview(input));
  server.handle(imagePreviewChunkRpc, (input) => handlers.imagePreviewChunk(input));
  server.handle(searchAttachmentRpc, (input) => handlers.searchAttachment(input));
  server.handle(resolveObjectRpc, (input) => handlers.resolveObject(input));
  server.handle(verifyConnectionRpc, () => handlers.verifyConnection());

  return () => {
    handlers.clear();
  };
}
