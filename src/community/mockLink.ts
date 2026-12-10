import { Observable } from "rxjs";

import { ApolloLink } from "../link/core/ApolloLink.js";
import type { FetchResult, Operation } from "../link/core/deprecated.js";
import type { MockServer } from "./mockServer.js";

/**
 * 把内存里的 MockServer 接到 Apollo 链路上：按 operationName 分发，
 * 返回与真实 HTTP 链路同构的 FetchResult。
 */
export function createCommunityMockLink(server: MockServer): ApolloLink {
  return new ApolloLink((operation: Operation) => {
    return new Observable<FetchResult>((observer) => {
      try {
        observer.next(resolveOperation(server, operation));
        observer.complete();
      } catch (error) {
        observer.error(error);
      }
    });
  });
}

function resolveOperation(
  server: MockServer,
  operation: Operation
): FetchResult {
  const { operationName, variables } = operation;
  switch (operationName) {
    case "FeedQuery":
      return { data: { feed: server.posts } };
    case "PostDetailQuery": {
      const post = server.getPost(String(variables.postId));
      if (!post) {
        throw new Error(`Unknown post: ${String(variables.postId)}`);
      }
      return { data: { post } };
    }
    case "ProfileQuery": {
      const user = server.getUser(String(variables.userId));
      if (!user) {
        throw new Error(`Unknown user: ${String(variables.userId)}`);
      }
      return { data: { user } };
    }
    case "RenameProfile": {
      const user = server.renameProfile(
        String(variables.userId),
        String(variables.name)
      );
      return { data: { renameProfile: user } };
    }
    default:
      throw new Error(`Unhandled operation: ${operationName}`);
  }
}
