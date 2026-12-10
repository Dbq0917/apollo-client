/**
 * 社区后台前端领域模型。
 *
 * 所有实体都带稳定的 `id` 与 `__typename`，这是 InMemoryCache 能够把
 * "动态里的作者"、"评论里的评论人"、"个人页用户"归一化为同一个缓存对象的前提。
 */

export interface User {
  __typename: "User";
  id: string;
  /** 昵称，改名接口更新的就是这个字段 */
  name: string;
  /** 头衔，评论区列表展示用（Member / Moderator ...） */
  role: string;
  /** 头像，详情页必须保留 */
  avatarUrl: string;
  /** 邮箱，详情页必须保留 */
  email: string;
}

export interface Comment {
  __typename: "Comment";
  id: string;
  postId: string;
  body: string;
  createdAt: string;
  /** 归一化引用：同一个人在任何地方都指向同一个 User 缓存实体 */
  author: User;
}

export interface Post {
  __typename: "Post";
  id: string;
  title: string;
  body: string;
  createdAt: string;
  author: User;
  comments: Comment[];
}

export interface FeedData {
  feed: Post[];
}

export interface ProfileData {
  user: User;
}

export interface RenameProfileInput {
  userId: string;
  name: string;
}

export interface RenameProfileData {
  renameProfile: User;
}
