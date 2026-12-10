import { InMemoryCache } from "../cache/inmemory/inMemoryCache.js";
import type { NormalizedCacheObject } from "../cache/inmemory/types.js";
import { gql } from "../core/index.js";
import type { Post, User } from "./types.js";

/**
 * 复现修复前的旧缓存策略，仅用于回归对照测试：
 *
 * - User 没有自己的归一化 key（dataIdFromObject 对 User 返回 undefined），
 *   于是每个嵌套作者都被内联进所属 Post / Comment，同一个用户存了 N 份副本；
 * - 改名 mutation 即使返回新 User，也只会更新某一处内联副本，列表卡片、
 *   评论、个人页各读各的，名字互不同步；
 * - 300 条动态 + 50 个用户的场景下，逻辑对象数膨胀到 601（300 Post +
 *   300 份 User 副本 + ROOT_QUERY），体积约为归一化方案的 1.4 倍。
 */
export function createLegacyInlineCache(): InMemoryCache {
  return new InMemoryCache({
    dataIdFromObject: (object) => {
      if (object.__typename === "User") {
        // 旧代码的问题根源：User 拿不到稳定 key，被迫内联
        return undefined;
      }
      return `${object.__typename}:${(object as { id?: string }).id ?? ""}`;
    },
  });
}

/** 递归统计缓存快照里的逻辑对象数（把内联嵌套对象也逐个计入）。 */
export function countLogicalObjects(snapshot: NormalizedCacheObject): number {
  let count = 0;
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (value && typeof value === "object") {
      const node = value as Record<string, unknown>;
      // __ref 是引用，不是新对象
      if (typeof node.__ref === "string") {
        return;
      }
      // 只统计带 __typename 的业务实体（Post / User / Comment ...）；
      // ROOT_QUERY 上的 Query 标记与根对象本身都在函数末尾单独处理。
      if (typeof node.__typename === "string" && node.__typename !== "Query") {
        count += 1;
      }
      Object.values(node).forEach(visit);
    }
  };
  visit(snapshot);
  count += 1; // ROOT_QUERY 根对象
  return count;
}

interface FeedShape {
  feed: Post[];
}

/** 用与题目一致的"动态 + 内联作者"形状填充旧缓存。 */
export function seedLegacyFeedCache(cache: InMemoryCache, posts: Post[]): void {
  const data: FeedShape = {
    feed: posts.map((post) => ({
      ...post,
      author: { ...(post.author as User) },
    })),
  };
  cache.writeQuery({
    query: LEGACY_FEED_QUERY,
    data,
  });
}

const LEGACY_FEED_QUERY = gql`
  query LegacyFeedQuery {
    feed {
      id
      title
      body
      createdAt
      author {
        id
        name
        role
        avatarUrl
        email
      }
    }
  }
`;
