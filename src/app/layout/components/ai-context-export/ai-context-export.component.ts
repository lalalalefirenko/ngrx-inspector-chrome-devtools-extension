import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { merge } from 'rxjs';
import { ActionsStore } from '../../../core/services/actions-store.service';
import { PreparedAiExport } from '../../../core/models/ai-context-export.model';
import { AI_EXPORT_SCENARIO_LENGTH } from '../../../core/constants/ai-context-export.constants';
import {
  buildAiExportText,
  prepareAiExport,
} from '../../../core/utils/ai-context-export.utils';

/** Prepares a captured interaction for an AI agent in an IDE. */
@Component({
  selector: 'ai-context-export',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule],
  templateUrl: './ai-context-export.component.html',
  styleUrl: './ai-context-export.component.scss',
})
export class AiContextExportComponent {
  //region DI
  private readonly _store = inject(ActionsStore);
  private readonly _destroyRef = inject(DestroyRef);
  //endregion

  //region Fields
  /** The native modal and its opening control. */
  private readonly _dialog =
    viewChild.required<ElementRef<HTMLDialogElement>>('exportDialog');
  private readonly _trigger =
    viewChild.required<ElementRef<HTMLButtonElement>>('exportTrigger');
  /** Prepared values for the currently frozen interaction. */
  private readonly _prepared = signal<PreparedAiExport | undefined>(undefined);
  /** Generations identifying an open window and its current text. */
  private _session = 0;
  private _textRevision = 0;
  private _openedEpoch = 0;
  /** Free-form description of the user interaction. */
  readonly scenarioControl = new FormControl('', { nonNullable: true });
  /** Should action payloads appear in the exported data? */
  readonly payloadControl = new FormControl(true, { nonNullable: true });
  private readonly _scenario = toSignal(this.scenarioControl.valueChanges, {
    initialValue: '',
  });
  private readonly _includesPayloads = toSignal(
    this.payloadControl.valueChanges,
    { initialValue: true },
  );
  /** Is an export dialog currently open? */
  readonly isOpen = signal(false);
  /** Is a clipboard request still pending? */
  readonly isCopying = signal(false);
  /** Was the current revision successfully copied? */
  readonly isCopied = signal(false);
  /** Failure message for automatic clipboard access. */
  readonly copyError = signal('');
  /** Maximum description length. */
  readonly maxScenarioLength = AI_EXPORT_SCENARIO_LENGTH;
  /** Are there captured, non-metadata events? */
  readonly hasActions = computed(() =>
    this._store.actions().some((record) => !record.isMeta),
  );
  /** Frozen capture boundaries displayed above the preview. */
  readonly capture = computed(() => this._prepared()?.capture);
  /** Exact text that will be passed to the clipboard. */
  readonly exportText = computed(() => {
    const prepared = this._prepared();
    return prepared
      ? buildAiExportText(prepared, this._scenario(), this._includesPayloads())
      : { text: '', byteLength: 0, isTooLarge: false };
  });
  //endregion

  //region Effects
  /** Releases a frozen interaction on clear or page navigation. */
  private readonly _closeOnHistoryReset = effect(() => {
    const epoch = this._store.historyEpoch();
    if (this.isOpen() && epoch !== this._openedEpoch) this.close();
  });
  //endregion

  constructor() {
    merge(this.scenarioControl.valueChanges, this.payloadControl.valueChanges)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this._textRevision++;
        this.isCopied.set(false);
        this.copyError.set('');
      });
    this._destroyRef.onDestroy(() => {
      this._session++;
      this._prepared.set(undefined);
    });
  }

  //region Events
  /** Freezes the retained history and opens the export dialog. */
  open(): void {
    if (this.isOpen() || !this.hasActions()) return;
    const snapshot = this._store.captureExportSnapshot();
    this._session++;
    this._openedEpoch = snapshot.historyEpoch;
    this._prepared.set(prepareAiExport(snapshot));
    this.isOpen.set(true);
    this._dialog().nativeElement.showModal();
  }

  /** Closes the window and releases all prepared data. */
  close(): void {
    if (!this.isOpen()) return;
    this._session++;
    this.isOpen.set(false);
    this._prepared.set(undefined);
    this.isCopying.set(false);
    this.isCopied.set(false);
    this.copyError.set('');
    this.scenarioControl.reset('');
    this.payloadControl.reset(true);
    const dialog = this._dialog().nativeElement;
    if (dialog.open) dialog.close();
    this._trigger().nativeElement.focus();
  }

  /** Handles Escape through the same cleanup path as Close. */
  cancel(event: Event): void {
    event.preventDefault();
    this.close();
  }

  /** Ignores a queued native close event from a previously opened window. */
  dialogClosed(): void {
    if (!this._dialog().nativeElement.open) this.close();
  }

  /** Copies a revision and announces success only while it is still current. */
  async copy(): Promise<void> {
    const exported = this.exportText();
    if (
      !this.isOpen() ||
      this.isCopying() ||
      exported.isTooLarge ||
      !exported.text
    )
      return;
    const session = this._session;
    const revision = this._textRevision;
    this.isCopying.set(true);
    this.isCopied.set(false);
    this.copyError.set('');
    try {
      await navigator.clipboard.writeText(exported.text);
      if (session === this._session && revision === this._textRevision)
        this.isCopied.set(true);
    } catch {
      if (session === this._session && revision === this._textRevision) {
        this.copyError.set(
          'Could not copy automatically. Select and copy the preview.',
        );
      }
    } finally {
      if (session === this._session) this.isCopying.set(false);
    }
  }
  //endregion
}
