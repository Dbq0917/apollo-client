import { useMutation, useQuery } from "../react/index.js";
import {
  FEED_QUERY,
  PROFILE_QUERY,
  RENAME_PROFILE_MUTATION,
} from "./documents.js";
import type {
  FeedData,
  ProfileData,
  RenameProfileData,
  RenameProfileInput,
} from "./types.js";

/** 动态列表：卡片作者与评论作者都读归一化后的 User 实体。 */
export function useFeed() {
  return useQuery<FeedData>(FEED_QUERY);
}

/** 个人页：读取含头像、邮箱的完整 User 实体。 */
export function useProfile(userId: string) {
  return useQuery<ProfileData>(PROFILE_QUERY, {
    variables: { userId },
  });
}

/**
 * 改名。mutation 返回完整 User，Apollo 按 User:<id> 原地写入；
 * 因为列表卡片、评论、个人页引用的是同一个实体，三处 watcher
 * 会被同一次缓存写入驱动重渲染，不需要任何手动 update 或整页刷新。
 */
export function useRenameProfile() {
  return useMutation<RenameProfileData, RenameProfileInput>(
    RENAME_PROFILE_MUTATION
  );
}
