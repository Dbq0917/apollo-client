import { ApolloClient } from "../core/ApolloClient.js";
import type { ApolloLink } from "../link/core/ApolloLink.js";
import { createCommunityCache } from "./cache.js";

export interface CreateCommunityClientOptions {
  link: ApolloLink;
}

/**
 * 社区后台统一入口：一个 client、一个归一化缓存、一条链路。
 * 列表 / 评论 / 个人页全部共享这份缓存，这是改名三边同步的结构保证。
 */
export function createCommunityClient(
  options: CreateCommunityClientOptions
): ApolloClient {
  return new ApolloClient({
    cache: createCommunityCache(),
    link: options.link,
    // 后台系统不需要重复发送已缓存数据的请求；watchQuery 默认
    // cache-first，命中缓存时同步出结果，是首屏压进 200ms 的关键。
    defaultOptions: {
      watchQuery: {
        fetchPolicy: "cache-first",
        nextFetchPolicy: "cache-first",
      },
    },
  });
}
