import type {
  ComponentRuntimeInfo,
  ContentChange,
  ContentChangeInput,
  InstanceCount,
  LocationPrecision,
  PendingContentChange,
  PostChangesRequest,
  PostCommentsRequest,
  PostContentChangesRequest,
  ScreenComment,
  ScreenCommentInput,
  StyleChange,
  StyleChangeInput,
  StyleToken,
  StyleWhitelistProps,
  Viewport,
  WordDiffPart,
} from '@domirror/shared';
import { BRIDGE_OWNER_MAX } from '@domirror/shared';
import * as z from 'zod/v4';

const PositiveInt = z.number().int().positive();
/** 코멘트의 자유 서술 보조 문자열(`selectorHint`·`pageUrl`) 상한. */
const TEXT_MAX = 2048;
/** 스타일 화이트리스트 props 각 값의 최대 길이(INT-016). */
const STYLE_PROP_MAX = 200;
/** 텍스트 편집 before/after 최대 길이(INT-019 NFR-5). */
export const CONTENT_TEXT_MAX = 2000;
/** 요소 삭제 텍스트 미리보기 최대 길이(INT-019 FR-5·NFR-5). */
export const REMOVE_PREVIEW_MAX = 80;
/** 런타임 위치의 정확도(INT-011 FR-5). 변경 source에서는 미기재=빌드 플러그인 위치다(INT-013). */
const LocationPrecisionSchema = z.enum(['exact', 'line-unverified']) satisfies z.ZodType<LocationPrecision>;

/** 같은 컴포넌트 화면 렌더 수(INT-012 FR-8). capped=true면 방문 상한 도달(`N+`). */
const InstanceCountSchema = z.object({
  count: PositiveInt,
  capped: z.boolean(),
}) satisfies z.ZodType<InstanceCount>;

/** 스타일 조건부 props 화이트리스트(INT-016). 최소 1개 키를 포함해야 하며 비화이트리스트 키는 zod 기본 strip으로 제거된다. */
const StyleWhitelistPropsSchema = z
  .object({
    variant: z.string().min(1).max(STYLE_PROP_MAX).optional(),
    size: z.string().min(1).max(STYLE_PROP_MAX).optional(),
    className: z.string().min(1).max(STYLE_PROP_MAX).optional(),
  })
  .refine((v) => v.variant !== undefined || v.size !== undefined || v.className !== undefined, {
    message: 'styleProps must contain at least one whitelist key',
  }) satisfies z.ZodType<StyleWhitelistProps>;

/** 적용한 CSS 사용자 정의 속성(디자인 토큰) 이름·해석값(INT-018 FR-10·NFR-4). */
const StyleTokenSchema = z.object({
  name: z.string().regex(/^--[A-Za-z0-9_-]+$/).max(STYLE_PROP_MAX),
  value: z.string().max(STYLE_PROP_MAX),
}) satisfies z.ZodType<StyleToken>;

/** 변경 기록 시점의 뷰포트 폭과 기본 브레이크포인트 구간(INT-022). */
const ViewportSchema = z.object({
  width: z.number().int().nonnegative(),
  breakpoint: z.enum(['mobile', 'tablet', 'desktop']),
}) satisfies z.ZodType<Viewport>;

const ChangeSourceSchema = z.object({
  file: z.string().min(1),
  line: PositiveInt,
  column: PositiveInt,
  inherited: z.boolean(),
  protected: z.boolean().optional(),
  precision: LocationPrecisionSchema.optional(),
});

export const StyleChangeInputSchema = z.object({
  id: z.string().min(1),
  source: ChangeSourceSchema,
  selectorHint: z.string(),
  property: z.string().min(1),
  before: z.object({
    authored: z.string().nullable(),
    computed: z.string(),
  }),
  after: z.string(),
  pageUrl: z.string(),
  createdAt: z.string(),
  instanceCount: InstanceCountSchema.optional(),
  styleProps: StyleWhitelistPropsSchema.optional(),
  token: StyleTokenSchema.optional(),
  viewport: ViewportSchema.optional(),
}) satisfies z.ZodType<StyleChangeInput>;

export const StyleChangeSchema = StyleChangeInputSchema.extend({
  status: z.enum(['pending', 'applied']),
}) satisfies z.ZodType<StyleChange>;

export const ProtectedAreaWarningSchema = z.object({
  code: z.literal('protected-area'),
  reason: z.enum(['pattern', 'node_modules']),
  message: z.string(),
});

export const PendingChangeSchema = StyleChangeSchema.extend({
  warning: ProtectedAreaWarningSchema.optional(),
});

export const PostChangesRequestSchema = z.object({
  changes: z.array(StyleChangeInputSchema),
}) satisfies z.ZodType<PostChangesRequest>;

/** 런타임 위치의 정확도(INT-011 FR-5). 라인을 신뢰할 수 없으면 `line-unverified`다. */
const RuntimeSourceRefSchema = z.object({
  file: z.string().min(1).max(TEXT_MAX),
  line: PositiveInt.optional(),
  column: PositiveInt.optional(),
  precision: LocationPrecisionSchema,
});

/** React DevTools hook·fiber에서 얻은 컴포넌트 정보(선택 필드, INT-011 FR-9). */
export const ComponentRuntimeInfoSchema = z.object({
  name: z.string().min(1).max(TEXT_MAX),
  definition: RuntimeSourceRefSchema.optional(),
  callSite: RuntimeSourceRefSchema.optional(),
  owners: z.array(z.string().max(TEXT_MAX)).max(BRIDGE_OWNER_MAX).optional(),
  via: z.enum(['plugin', 'devtools', 'fiber']),
}) satisfies z.ZodType<ComponentRuntimeInfo>;

export const ScreenCommentInputSchema = z.object({
  id: z.string().min(1),
  source: z.object({
    file: z.string().min(1),
    line: PositiveInt,
    column: PositiveInt,
    inherited: z.boolean(),
  }),
  selectorHint: z.string().max(TEXT_MAX),
  pageUrl: z.string().max(TEXT_MAX),
  body: z.string().min(1).max(2000),
  createdAt: z.iso.datetime(),
  // 런타임(DevTools·fiber)에서 얻은 컴포넌트 정보. 없으면 생략되는 선택 필드다(INT-011 FR-9·NFR-2).
  component: ComponentRuntimeInfoSchema.optional(),
}) satisfies z.ZodType<ScreenCommentInput>;

export const ScreenCommentSchema = ScreenCommentInputSchema.extend({
  status: z.enum(['open', 'resolved']),
}) satisfies z.ZodType<ScreenComment>;

export const PostCommentsRequestSchema = z.object({
  comments: z.array(ScreenCommentInputSchema),
}) satisfies z.ZodType<PostCommentsRequest>;

export const WordDiffPartSchema = z.object({
  op: z.enum(['equal', 'insert', 'delete']),
  text: z.string().max(CONTENT_TEXT_MAX),
}) satisfies z.ZodType<WordDiffPart>;

const ContentChangeCommonFields = {
  id: z.string().min(1),
  source: ChangeSourceSchema,
  selectorHint: z.string(),
  pageUrl: z.string(),
  createdAt: z.string(),
  viewport: ViewportSchema.optional(),
};

export const TextContentChangeInputSchema = z.object({
  ...ContentChangeCommonFields,
  kind: z.literal('text'),
  before: z.string().max(CONTENT_TEXT_MAX),
  after: z.string().max(CONTENT_TEXT_MAX),
  diff: z.array(WordDiffPartSchema),
});

export const RemoveContentChangeInputSchema = z.object({
  ...ContentChangeCommonFields,
  kind: z.literal('remove'),
  tag: z.string().min(1),
  textPreview: z.string().max(REMOVE_PREVIEW_MAX),
});

export const ContentChangeInputSchema = z.discriminatedUnion('kind', [
  TextContentChangeInputSchema,
  RemoveContentChangeInputSchema,
]) satisfies z.ZodType<ContentChangeInput>;

export const ContentChangeSchema = z.discriminatedUnion('kind', [
  TextContentChangeInputSchema.extend({ status: z.enum(['pending', 'applied']) }),
  RemoveContentChangeInputSchema.extend({ status: z.enum(['pending', 'applied']) }),
]) satisfies z.ZodType<ContentChange>;

export const PendingContentChangeSchema = z.discriminatedUnion('kind', [
  TextContentChangeInputSchema.extend({
    status: z.enum(['pending', 'applied']),
    warning: ProtectedAreaWarningSchema.optional(),
  }),
  RemoveContentChangeInputSchema.extend({
    status: z.enum(['pending', 'applied']),
    warning: ProtectedAreaWarningSchema.optional(),
  }),
]) satisfies z.ZodType<PendingContentChange>;

export const PostContentChangesRequestSchema = z.object({
  changes: z.array(ContentChangeInputSchema),
}) satisfies z.ZodType<PostContentChangesRequest>;
