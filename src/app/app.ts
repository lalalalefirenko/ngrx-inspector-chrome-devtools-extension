import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  WritableSignal,
} from '@angular/core';
import { ActionDetailsComponent } from './layout/components/action-details/action-details.component';
import { ActionsListComponent } from './layout/components/actions-list/actions-list.component';
import { SettingsComponent } from './layout/components/settings/settings.component';
import { AiContextExportComponent } from './layout/components/ai-context-export/ai-context-export.component';
import { ActionsStore } from './core/services/actions-store.service';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged, map } from 'rxjs';
import { ClearAllSvgComponent } from './layout/components/svg/clear-all-svg/clear-all-svg.component';
import { SettingsSvgComponent } from './layout/components/svg/settings-svg/settings-svg.component';
import {
  ActionsBridgeService,
  ConnectionStatus,
} from './core/services/actions-bridge.service';

const CONNECTION_STATES: Record<
  ConnectionStatus,
  { label: string; description: string }
> = {
  waiting: {
    label: 'Waiting for NgRx',
    description: 'Waiting for an action from this page.',
  },
  connected: {
    label: 'Connected',
    description: 'Receiving actions from this page.',
  },
  reconnecting: {
    label: 'Reconnecting…',
    description: 'Connection lost. Reconnecting automatically.',
  },
  paused: {
    label: 'Paused',
    description: 'Capture pauses while this panel is hidden.',
  },
  mock: {
    label: 'Mock data',
    description: 'Showing sample actions outside Chrome DevTools.',
  },
};

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  selector: 'app-root',
  imports: [
    ActionsListComponent,
    ActionDetailsComponent,
    SettingsComponent,
    AiContextExportComponent,
    ReactiveFormsModule,
    ClearAllSvgComponent,
    SettingsSvgComponent,
  ],
  templateUrl: 'app.html',
  styleUrl: 'app.scss',
})
export class App {
  //region DI

  private readonly _storeService: ActionsStore = inject(ActionsStore);

  private readonly _bridgeService = inject(ActionsBridgeService);

  //endregion
  //region Fields

  readonly connectionStatus = this._bridgeService.connectionStatus;

  readonly connectionInfo = computed(
    () => CONNECTION_STATES[this.connectionStatus()],
  );

  /**
   * Is the settings component currently open?
   */
  readonly isSettingsOpened: WritableSignal<boolean> = signal(false);

  /**
   * Control for searching actions by string.
   */
  readonly searchControl: FormControl<string> = new FormControl('', {
    nonNullable: true,
  });

  //endregion

  constructor() {
    this.searchControl.valueChanges
      .pipe(
        map((value) => (value.length >= 2 ? value : '')),
        distinctUntilChanged(),
        debounceTime(300),
        takeUntilDestroyed(),
      )
      .subscribe((value) => this._storeService.searchValue.set(value));
  }

  //region Events

  /**
   * Toggles the display of the settings panel.
   */
  toggleSettings(): void {
    this.isSettingsOpened.update((v: boolean): boolean => !v);
  }

  /**
   * Closes the settings panel.
   */
  closeSettings(): void {
    this.isSettingsOpened.set(false);
  }

  /**
   * Handler for the button that clears actions data.
   */
  clearActionsData(): void {
    this.searchControl.setValue('');
    this._storeService.clear();
  }

  //endregion
}
