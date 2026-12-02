import type { PSEUDO_STATES } from './constants.js';

export interface InjectResult {
  code: string;
  map: unknown;
}

export interface InjectorContext {
  root: string;
  /** core가 판정 함수를 넘긴다. 없으면 DS 판정을 하지 않는다. */
  isDesignSystem?: (target: { file?: string; specifier?: string }) => boolean;
  isProtected?: (file: string) => boolean;
}

/** 프레임워크별 주입기 공통 인터페이스 (FR-4). */
export interface Injector {
  name: string;
  test(id: string): boolean;
  transform(code: string, id: string, ctx: InjectorContext): InjectResult | null;
}

/** 같은 컴포넌트 type의 현재 커밋 트리 fiber 수(INT-012 FR-5). 방문 상한 도달 시 capped=true → `N+` 표시. */
export interface InstanceCount {
  count: number; // 1 이상 정수
  capped: boolean;
}

/** 스타일 조건부 props 화이트리스트(INT-016). 최상위 원시 문자열만 허용하며 민감 키는 포함하지 않는다. */
export interface StyleWhitelistProps {
  variant?: string;
  size?: string;
  className?: string;
}

/** 적용한 CSS 사용자 정의 속성(디자인 토큰)과 기록 시점 선택 요소 문맥의 해석값(INT-018). */
export interface StyleToken {
  name: string;
  value: string;
}

/** 뷰포트 기본 브레이크포인트 구간(INT-022). width < 768 mobile, < 1024 tablet, 그 외 desktop. */
export type Breakpoint = 'mobile' | 'tablet' | 'desktop';

/** 변경 기록 시점의 뷰포트 폭과 기본 구간 이름(INT-022). */
export interface Viewport {
  /** 기록 시점 window.innerWidth(px, CSS 미디어 쿼리 width와 같은 기준). */
  width: number;
  /** 기본 구간 이름: width < 768 mobile, < 1024 tablet, 그 외 desktop. */
  breakpoint: Breakpoint;
}

/** 지원하는 의사 상태 4종(INT-024). */
export type PseudoState = (typeof PSEUDO_STATES)[number];

export type ChangeStatus = 'pending' | 'in_progress' | 'applied';

export type CommentStatus = 'open' | 'in_progress' | 'resolved';

/** 스타일/콘텐츠 변경 대상의 출처 구분(외부 라이브러리 node_modules vs 프로젝트 내부). */
export type ChangeOrigin = 'project' | 'node_modules';

/** 변경 전 속성값과 선택적 CSS @layer 승리 규칙 메타데이터. */
export interface BeforeValue {
  authored: string | null;
  computed: string;
  layer?: string | null;
  unlayered?: boolean;
  important?: boolean;
}

/** 변경 대상 요소의 문서 CSS @layer 선언 순서 및 승리 규칙 컨텍스트. */
export interface CssLayerContext {
  documentLayers: string[];
  winningLayer: string | null;
  winningUnlayered: boolean;
  winningImportant?: boolean;
}

export interface StyleChange {
  id: string;
  source: {
    file: string;
    line: number;
    column: number;
    inherited: boolean;
    protected?: boolean;
    /** 미기재=빌드 플러그인 위치. exact/line-unverified=React 런타임 위치(INT-013). */
    precision?: LocationPrecision;
    /** 외부 라이브러리 출처 구분(선택). */
    origin?: ChangeOrigin;
    /** 외부 라이브러리 패키지명(예: '@mui/material', 선택). */
    externalPackage?: string;
  };
  selectorHint: string;
  property: string;
  before: BeforeValue;
  after: string;
  pageUrl: string;
  createdAt: string;
  /** 변경 기록 시점의 같은 컴포넌트 화면 렌더 수(선택, INT-012 FR-8). */
  instanceCount?: InstanceCount;
  /** 변경 기록 시점의 스타일 조건부 화이트리스트 props(선택, INT-016). */
  styleProps?: StyleWhitelistProps;
  /** 적용한 디자인 토큰 이름과 기록 시점 선택 요소 문맥의 해석값(선택, INT-018). */
  token?: StyleToken;
  /** 변경 기록 시점의 뷰포트 폭과 기본 구간 이름(선택, INT-022). */
  viewport?: Viewport;
  /** 편집 대상 의사 상태 (생략 시 기본 상태, INT-024). */
  pseudoState?: PseudoState;
  /** 변경 시점의 문서 @layer 순서 및 승리 규칙 컨텍스트(선택). */
  cssContext?: CssLayerContext;
  status: ChangeStatus;
}

export interface ProtectedAreaWarning {
  code: 'protected-area';
  reason: 'pattern' | 'node_modules';
  message: string;
}

export type PendingChange = StyleChange & {
  warning?: ProtectedAreaWarning;
  hasScreenshot?: boolean;
  resolvedFile?: string;
  resolvedFileCandidates?: string[];
};

export type StyleChangeInput = Omit<StyleChange, 'status'>;

export interface PostChangesRequest {
  changes: StyleChangeInput[];
}

export interface PostChangesResponse {
  accepted: number;
  ids: string[];
}

export interface HealthResponse {
  name: 'domirror';
  version: string;
  pending: number;
}

export type ContentToWorkerMessage = {
  type: 'domirror:send';
  port: number;
  changes: StyleChangeInput[];
  contentChanges?: ContentChangeInput[];
  captureTargets?: CaptureTarget[];
};

export type WorkerToContentMessage = { type: 'domirror:toggle' };

export type SendResult = { ok: true; accepted: number } | { ok: false; error: string };

export type SendChangesResult = SendResult & { content?: SendResult };

export type ContentChangeKind = 'text' | 'remove';

export interface WordDiffPart {
  op: 'equal' | 'insert' | 'delete';
  text: string;
}

interface ContentChangeBase {
  id: string;
  source: StyleChange['source'];
  selectorHint: string;
  pageUrl: string;
  createdAt: string;
  /** 변경 기록 시점의 뷰포트 폭과 기본 구간 이름(선택, INT-022). */
  viewport?: Viewport;
  status: ChangeStatus;
}

export interface TextContentChange extends ContentChangeBase {
  kind: 'text';
  before: string;
  after: string;
  diff: WordDiffPart[];
}

export interface RemoveContentChange extends ContentChangeBase {
  kind: 'remove';
  tag: string;
  textPreview: string;
}

export type ContentChange = TextContentChange | RemoveContentChange;

export type ContentChangeInput = Omit<TextContentChange, 'status'> | Omit<RemoveContentChange, 'status'>;

export type PendingContentChange = ContentChange & {
  warning?: ProtectedAreaWarning;
  hasScreenshot?: boolean;
  resolvedFile?: string;
  resolvedFileCandidates?: string[];
};

export interface PostContentChangesRequest {
  changes: ContentChangeInput[];
}

/** 화면 위 코멘트. 서버 메모리 보관 항목. */
export interface ScreenComment {
  id: string;
  source: { file: string; line: number; column: number; inherited: boolean };
  selectorHint: string;
  pageUrl: string;
  body: string;
  createdAt: string;
  status: CommentStatus;
  /** 런타임(DevTools hook·fiber)에서 얻은 컴포넌트 정보. 없으면 생략한다(FR-9). */
  component?: ComponentRuntimeInfo;
}

/** 런타임 위치의 정확도(FR-5). */
export type LocationPrecision = 'exact' | 'line-unverified';

export interface RuntimeSourceRef {
  /** 프로젝트 상대 경로 우선. 못 줄이면 URL 경로. */
  file: string;
  /** 1-based. 미확인이면 생략한다. */
  line?: number;
  column?: number;
  precision: LocationPrecision;
}

export interface ComponentRuntimeInfo {
  /** displayName > name. 없으면 `Anonymous`. */
  name: string;
  /** 컴포넌트 정의 위치(선택 요소의 호스트 태그가 쓰인 위치). */
  definition?: RuntimeSourceRef;
  /** 컴포넌트를 사용한 JSX 위치. */
  callSite?: RuntimeSourceRef;
  /** 가까운 순 owner chain, 최대 `BRIDGE_OWNER_MAX`. */
  owners?: string[];
  via: 'plugin' | 'devtools' | 'fiber';
}

export type ScreenCommentInput = Omit<ScreenComment, 'status'>;

export interface PostCommentsRequest {
  comments: ScreenCommentInput[];
}

export interface PostCommentsResponse {
  accepted: number;
  ids: string[];
}

export type ContentToWorkerCommentsMessage = {
  type: 'domirror:send-comments';
  port: number;
  comments: ScreenCommentInput[];
  captureTargets?: CaptureTarget[];
};

export type ScreenshotTargetType = 'change' | 'comment' | 'content_change';

export type ScreenshotMimeType = 'image/webp' | 'image/jpeg' | 'image/png';

export interface CaptureRect {
  /** CSS px 기준 뷰포트 좌표 */
  x: number;
  y: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface CaptureTarget {
  targetType: ScreenshotTargetType;
  targetId: string;
  rect: CaptureRect;
  url: string;
}

export interface ElementScreenshotInput {
  targetType: ScreenshotTargetType;
  targetId: string;
  mimeType: ScreenshotMimeType;
  /** data: URL 접두사 없는 순수 Base64 문자열 */
  dataBase64: string;
  width: number;
  height: number;
  /** 디코딩된 바이너리 바이트 크기 */
  byteLength: number;
  url: string;
  capturedAt: string;
}

export type ElementScreenshot = ElementScreenshotInput;

export interface PostScreenshotsRequest {
  screenshots: ElementScreenshotInput[];
}

export interface PostScreenshotsResponse {
  received: number;
}

export interface StatusResponse {
  changes: { id: string; status: ChangeStatus }[];
  contentChanges: { id: string; status: ChangeStatus }[];
  comments: { id: string; status: CommentStatus }[];
}

export type ContentToWorkerStatusMessage = {
  type: 'domirror:status';
  port: number;
};

export type StatusResult = { ok: true; status: StatusResponse } | { ok: false; error: string };
