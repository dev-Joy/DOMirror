import type { PseudoState, StyleChangeInput } from '@domirror/shared';
import { AppliedStyles, type StyledElement } from './applier.js';
import { changeKey, markStale, originalValue, recordChange, removeChange, sendable, settleSent, type LocalChange } from './change-log.js';
import type { ReadComputed, VerifyItem } from './verify.js';

// 편집 상태 조정 로직(적용 이력 + 변경 내역 + 전송 중 잠금). DOM에 의존하지 않아 가짜 요소로 테스트한다.

/** 상태별 편집 오버라이드 반영기(INT-024). DOM 주입 컨트롤러와 분리해 단위 테스트 가능하게 둔다. */
export interface PseudoEditSink {
  setEdit(el: StyledElement, state: PseudoState, property: string, value: string): void;
  removeEdit(el: StyledElement, state: PseudoState, property: string): void;
  clearEdits(): void;
  setEditsSuspended?(suspended: boolean): void;
}

interface PseudoKeyRecord {
  state: PseudoState;
  property: string;
  elements: Map<StyledElement, string>;
}

/**
 * 편집 적용(FR-6)·기록(FR-7·E-2)·되돌리기(FR-8)·전송 정산(FR-9)을 함께 관리한다. 로그는 받아서 새 배열을 돌려준다.
 * 전송 응답을 기다리는 동안(`sending`)은 편집·되돌리기를 거부해(입력 배열을 그대로 돌려준다) 보낸 내용과 페이지·내역이 어긋나지 않게 한다.
 */
export class EditTracker {
  readonly #applied = new AppliedStyles();
  readonly #pseudoByKey = new Map<string, PseudoKeyRecord>();
  #sending = false;

  constructor(private readonly pseudoSink?: PseudoEditSink) {}

  /** 전송 응답 대기 중(편집·되돌리기 잠금). */
  get sending(): boolean {
    return this.#sending;
  }

  /** `change.before`는 적용 전 readBefore 결과다(이 요소의 원래 값 판정에 쓴다, D-2). 잠금 중이면 적용하지 않는다. */
  edit(log: readonly LocalChange[], el: StyledElement, change: LocalChange): LocalChange[] {
    if (this.#sending) return log as LocalChange[];
    const key = changeKey(change);
    if (change.pseudoState !== undefined) {
      let record = this.#pseudoByKey.get(key);
      if (!record) {
        record = { state: change.pseudoState, property: change.property, elements: new Map() };
        this.#pseudoByKey.set(key, record);
      }
      if (!record.elements.has(el)) record.elements.set(el, originalValue(change));
      const orig = record.elements.get(el)!;
      if (change.after.trim() === orig) {
        this.pseudoSink?.removeEdit(el, change.pseudoState, change.property);
        record.elements.delete(el);
      } else {
        this.pseudoSink?.setEdit(el, change.pseudoState, change.property, change.after);
      }
      if (record.elements.size === 0) {
        this.#pseudoByKey.delete(key);
        return recordChange(log, change, false);
      }
      return recordChange(log, change, true);
    }
    return recordChange(log, change, this.#applied.apply(key, el, change.property, change.after, originalValue(change)));
  }

  /** 항목 1건을 되돌린다. 대상이 없거나 잠금 중이면 입력 배열을 그대로 돌려준다(호출 측이 저장·렌더를 건너뛴다). */
  revert(log: readonly LocalChange[], id: string): LocalChange[] {
    if (this.#sending) return log as LocalChange[];
    const target = log.find((c) => c.id === id);
    if (!target) return log as LocalChange[];
    const key = changeKey(target);
    if (target.pseudoState !== undefined) {
      const record = this.#pseudoByKey.get(key);
      if (record) {
        this.#pseudoByKey.delete(key);
        for (const el of record.elements.keys()) this.pseudoSink?.removeEdit(el, record.state, record.property);
      }
    } else {
      this.#applied.revert(key);
    }
    return removeChange(log, id);
  }

  /** 잠금 중이면 입력 배열을 그대로 돌려준다. */
  revertAll(log: readonly LocalChange[]): LocalChange[] {
    if (this.#sending) return log as LocalChange[];
    for (const c of log) {
      const key = changeKey(c);
      if (c.pseudoState !== undefined) {
        const record = this.#pseudoByKey.get(key);
        if (record) {
          this.#pseudoByKey.delete(key);
          for (const el of record.elements.keys()) this.pseudoSink?.removeEdit(el, record.state, record.property);
        }
      } else {
        this.#applied.revert(key);
      }
    }
    this.#pseudoByKey.clear();
    this.pseudoSink?.clearEdits();
    return [];
  }

  /** 변경 항목(key)에 연결된 현재 추적 요소 목록을 반환한다(INT-023 FR-1). */
  elementsFor(key: string): StyledElement[] {
    const pseudo = this.#pseudoByKey.get(key);
    if (pseudo) return [...pseudo.elements.keys()];
    return this.#applied.elementsFor(key);
  }

  /** 전송 대상(위치 있는 항목)을 고른다. 1건 이상이면 응답 처리(finishSend)까지 편집·되돌리기를 잠근다. */
  beginSend(log: readonly LocalChange[]): StyleChangeInput[] {
    const changes = sendable(log);
    if (changes.length > 0) this.#sending = true;
    return changes;
  }

  /** 전송 성공 정산: 보낸 key의 요소 추적을 전송 기록으로 옮기고(페이지 표시는 보낸 값 그대로) 보낸 항목을 내역에서 뺀다. 잠금은 finishSend가 푼다. */
  endSend(log: readonly LocalChange[], sent: readonly StyleChangeInput[]): LocalChange[] {
    for (const s of sent) {
      const key = changeKey(s);
      if (s.pseudoState !== undefined) {
        // 의사 상태 편집은 기본 상태 getComputedStyle 반영 확인 대상에서 제외한다(INT-024 FR-9).
        this.#pseudoByKey.delete(key);
      } else {
        this.#applied.markSent(key, s.after, { selectorHint: s.selectorHint, source: s.source });
      }
    }
    return settleSent(log, sent);
  }

  /** 반영 확인할 전송 항목 수(FR-2 활성 조건). */
  get sentCount(): number {
    return this.#applied.sentCount;
  }

  /** 반영 확인(FR-3·FR-4): 전송 기록을 해제·비교한 결과. 전송 중이면 null(잠금, E-1)이고 상태를 바꾸지 않는다. */
  verifySent(read: ReadComputed): VerifyItem[] | null {
    if (this.#sending) return null;
    return this.#applied.releaseSent(read);
  }

  /** 응답 처리 끝(성공·실패·예외 공통): 잠금을 푼다. */
  finishSend(): void {
    this.#sending = false;
  }

  /** 분리된 요소의 항목을 stale로 표시한다(E-6·HMR). 잠금 중에도 동작한다. 바뀐 게 없으면 같은 배열을 돌려준다. */
  pruneDetached(log: LocalChange[]): LocalChange[] {
    const keys = this.#applied.pruneDetached();
    for (const [key, record] of this.#pseudoByKey) {
      for (const el of record.elements.keys()) {
        if (el.isConnected) continue;
        record.elements.delete(el);
        this.pseudoSink?.removeEdit(el, record.state, record.property);
        keys.add(key);
      }
      if (record.elements.size === 0) this.#pseudoByKey.delete(key);
    }
    return markStale(log, keys);
  }

  /** 의사 상태 활성 중 기본 인라인 `!important`를 일시 유예한다(INT-024 E-4). */
  suspendBaseInline(el: StyledElement): void {
    this.#applied.suspendElement(el);
  }

  /** 의사 상태 해제 시 일시 유예한 기본 인라인을 복원한다(INT-024 E-4). */
  resumeBaseInline(el: StyledElement): void {
    this.#applied.resumeElement(el);
  }

  /** 미전송 미리보기를 일시 해제한다(INT-025). 전송 중이면 무시한다. */
  suspendPreview(): void {
    if (this.#sending) return;
    this.#applied.suspendPreview();
    this.pseudoSink?.setEditsSuspended?.(true);
  }

  /** 일시 해제한 미전송 미리보기를 재적용한다(INT-025). 전송 중이면 무시한다. */
  resumePreview(): void {
    if (this.#sending) return;
    this.#applied.resumePreview();
    this.pseudoSink?.setEditsSuspended?.(false);
  }

  restoreAll(): void {
    this.#applied.restoreAll();
    this.#pseudoByKey.clear();
    this.pseudoSink?.clearEdits();
    this.pseudoSink?.setEditsSuspended?.(false);
  }
}
