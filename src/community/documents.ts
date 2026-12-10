import { gql } from "../core/index.js";
import type { TypedDocumentNode } from "../core/index.js";
import type {
  FeedData,
  Post,
  ProfileData,
  RenameProfileData,
  RenameProfileInput,
} from "./types.js";

/**
 * 列表/评论/个人页共用同一份 User 字段形状，保证任何查询写入的 User
 * 都落在同一个归一化实体 `User:<id>` 上，改名后三边读到的名字必然一致。
 */
export const USER_CARD_FIELDS = gql`
  fragment UserCardFields on User {
    id
    name
    role
  }
`;

/**
 * 详情页需要的完整资料：头像与邮箱只在这里取，列表不查询它们，
 * 既不裁掉详情页字段，也不让首屏为用不到的字段买单。
 */
export const USER_DETAIL_FIELDS = gql`
  fragment UserDetailFields on User {
    ...UserCardFields
    avatarUrl
    email
  }
  ${USER_CARD_FIELDS}
`;

export const COMMENT_FIELDS = gql`
  fragment CommentFields on Comment {
    id
    postId
    body
    createdAt
    author {
      ...UserCardFields
    }
  }
  ${USER_CARD_FIELDS}
`;

export const FEED_QUERY: TypedDocumentNode<
  FeedData,
  Record<string, never>
> = gql`
  query FeedQuery {
    feed {
      id
      title
      body
      createdAt
      author {
        ...UserCardFields
      }
      comments {
        id
        author {
          ...UserCardFields
        }
      }
    }
  }
  ${USER_CARD_FIELDS}
`;

export const POST_DETAIL_QUERY: TypedDocumentNode<
  { post: Post },
  { postId: string }
> = gql`
  query PostDetailQuery($postId: ID!) {
    post(id: $postId) {
      id
      title
      body
      createdAt
      author {
        ...UserDetailFields
      }
      comments {
        ...CommentFields
      }
    }
  }
  ${USER_DETAIL_FIELDS}
  ${COMMENT_FIELDS}
`;

export const PROFILE_QUERY: TypedDocumentNode<ProfileData, { userId: string }> =
  gql`
  query ProfileQuery($userId: ID!) {
    user(id: $userId) {
      ...UserDetailFields
    }
  }
  ${USER_DETAIL_FIELDS}
`;

/**
 * 改名 mutation 直接返回更新后的完整 User 实体；Apollo 会按
 * dataIdFromObject 算出的 key 原地覆盖缓存里的 User:<id>，
 * 所有引用该实体的动态卡片、评论、个人页 watcher 自动收到新名字。
 */
export const RENAME_PROFILE_MUTATION: TypedDocumentNode<
  RenameProfileData,
  RenameProfileInput
> = gql`
  mutation RenameProfile($userId: ID!, $name: String!) {
    renameProfile(userId: $userId, name: $name) {
      ...UserDetailFields
    }
  }
  ${USER_DETAIL_FIELDS}
`;
