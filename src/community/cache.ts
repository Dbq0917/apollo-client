import { InMemoryCache } from "../cache/inmemory/inMemoryCache.js";
import type { NormalizedCacheObject } from "../cache/inmemory/types.js";

/**
 * 社区前端统一使用的缓存配置。
 *
 * 修复点（对应三个"说不通"）：
 *
 * 1.  每个带 id 的实体都按 `${__typename}:${id}` 归一化。动态卡片作者、
 *     评论作者、个人页用户只要 id 相同，就共享同一个 `User:<id>` 缓存对象，
 *     改名 mutation 原地覆盖该对象后，列表 / 评论 / 个人页三边立刻一致，
 *     不需要整页重载。
 * 2.  不再把嵌套作者对象内联进 Post/Comment（旧实现那样会让同一个用户
 *     在每条动态、每条评论里各存一份，300 动态 + 50 用户最终膨胀到
 *     601 个对象）。归一化后嵌套关系只存一条引用，对象总数与服务端
 *     记录数（351）基本持平。
 * 3.  字段合并保留 Apollo 默认的 merge（按 id 合并），不同查询选择的
 *     字段（列表只要 name/role，详情页额外要 avatarUrl/email）合并进
 *     同一个实体，详情页资料完整，列表首屏也不背多余字段的成本。
 */
export function createCommunityCache(): InMemoryCache {
  return new InMemoryCache({
    // InMemoryCache 默认按 `${__typename}:${id}` 归一化带 id 的实体：
    // 动态作者、评论作者、个人页用户只要 id 相同，就共享同一个 User:<id>
    // 缓存对象。这里只对根 feed 列表显式声明合并策略，实体 key 规则
    // 保持框架默认，避免 keyFields 数组形式产生冗长的 JSON 包裹 key。
    typePolicies: {
      Query: {
        fields: {
          // feed 是按接口返回顺序覆盖的根列表，显式合并避免数组拼接重复。
          feed: {
            merge: (_existing: unknown, incoming: Post[]) => incoming,
          },
        },
      },
    },
  });
}

interface Post {
  __typename?: "Post";
  id?: string;
}

/** 统计归一化缓存里的实体对象数（含 ROOT_QUERY 根对象）。 */
export function countCacheObjects(cache: InMemoryCache): number {
  const extracted: NormalizedCacheObject = cache.extract();
  return Object.keys(extracted).length;
}

/** 估算缓存序列化体积（字节），与 localStorage 持久化口径一致。 */
export function measureCacheBytes(cache: InMemoryCache): number {
  return byteLength(cache);
}

function byteLength(cache: InMemoryCache): number {
  const json = JSON.stringify(cache.extract());
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(json).byteLength;
  }
  return Buffer.byteLength(json);
}
