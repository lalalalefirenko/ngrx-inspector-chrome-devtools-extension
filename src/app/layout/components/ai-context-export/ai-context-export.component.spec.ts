import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionsStore } from '../../../core/services/actions-store.service';
import { SettingsStoreService } from '../../../core/services/settings-store.service';
import { AiContextExportComponent } from './ai-context-export.component';

describe('AiContextExportComponent', () => {
  let fixture: ComponentFixture<AiContextExportComponent>;
  let component: AiContextExportComponent;
  let store: ActionsStore;
  let writeText: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>;
  let originalClipboard: PropertyDescriptor | undefined;

  const add = (id: number, type = 'Action ' + id) =>
    store.add({
      id,
      type,
      timestamp: id,
      state: { count: id },
      payload: { secret: 'sample' },
    });
  const preview = (): HTMLTextAreaElement =>
    fixture.nativeElement.querySelector('#ai-export-preview');

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: SettingsStoreService, useValue: { filters: signal([]) } },
      ],
    });
    fixture = TestBed.createComponent(AiContextExportComponent);
    component = fixture.componentInstance;
    store = TestBed.inject(ActionsStore);
    await fixture.whenStable();
    const dialog: HTMLDialogElement =
      fixture.nativeElement.querySelector('dialog');
    Object.defineProperty(dialog, 'showModal', {
      value: () => {
        dialog.open = true;
      },
    });
    Object.defineProperty(dialog, 'close', {
      value: () => {
        dialog.open = false;
      },
    });
    writeText = vi
      .fn<(text: string) => Promise<void>>()
      .mockResolvedValue(undefined);
    originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    if (originalClipboard)
      Object.defineProperty(navigator, 'clipboard', originalClipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('disables export for an empty history or a metadata-only baseline', async () => {
    const trigger: HTMLButtonElement = fixture.nativeElement.querySelector(
      '[data-qa=ai-export-open-button]',
    );
    expect(trigger.disabled).toBe(true);
    add(1);
    await fixture.whenStable();
    expect(trigger.disabled).toBe(false);
    store.clear();
    await fixture.whenStable();
    expect(trigger.disabled).toBe(true);
  });

  it('copies the exact preview and omits payload when unchecked', async () => {
    add(1);
    component.open();
    component.scenarioControl.setValue('  Обновил страницу  ');
    component.payloadControl.setValue(false);
    await fixture.whenStable();
    const text = preview().value;
    expect(text).toContain('Обновил страницу');
    expect(text).not.toContain('sample');
    await component.copy();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(text);
    expect(component.isCopied()).toBe(true);
    component.scenarioControl.setValue('Другое действие');
    expect(component.isCopied()).toBe(false);
  });

  it('freezes events until reopened and closes on clear or navigation', async () => {
    add(1);
    component.open();
    const original = component.exportText().text;
    add(2);
    await fixture.whenStable();
    expect(component.exportText().text).toBe(original);
    expect(component.capture()?.actionCount).toBe(1);
    component.close();
    component.open();
    expect(component.capture()?.actionCount).toBe(2);
    store.clear();
    await fixture.whenStable();
    expect(component.isOpen()).toBe(false);
    expect(component.exportText().text).toBe('');
    add(3);
    component.open();
    store.reset();
    await fixture.whenStable();
    expect(component.isOpen()).toBe(false);
  });

  it.each(['scenario', 'payload'])(
    'does not announce stale clipboard success after editing %s',
    async (field) => {
      add(1);
      component.open();
      let resolveCopy!: () => void;
      writeText.mockReturnValue(
        new Promise<void>((resolve) => {
          resolveCopy = resolve;
        }),
      );
      const request = component.copy();
      expect(component.isCopying()).toBe(true);
      if (field === 'scenario')
        component.scenarioControl.setValue('Changed while copying');
      else component.payloadControl.setValue(false);
      resolveCopy();
      await request;
      expect(component.isCopied()).toBe(false);
      expect(component.isCopying()).toBe(false);
    },
  );

  it('ignores a clipboard completion from a previous dialog session', async () => {
    add(1);
    component.open();
    let resolveCopy!: () => void;
    writeText.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveCopy = resolve;
      }),
    );
    const request = component.copy();
    component.close();
    component.open();
    resolveCopy();
    await request;
    expect(component.isCopied()).toBe(false);
    expect(component.copyError()).toBe('');
  });

  it('keeps the preview available after denied or missing clipboard access', async () => {
    add(1);
    component.open();
    const original = component.exportText().text;
    writeText.mockRejectedValue(new Error('Denied'));
    await component.copy();
    expect(component.copyError()).toContain('Select and copy the preview');
    expect(component.exportText().text).toBe(original);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });
    await component.copy();
    expect(component.copyError()).toContain('Select and copy the preview');
    expect(component.isOpen()).toBe(true);
  });

  it('does not produce a preview or copy oversized mandatory metadata', async () => {
    add(1, 'a'.repeat(1_000_000));
    component.open();
    await fixture.whenStable();
    expect(component.exportText().isTooLarge).toBe(true);
    expect(preview().value).toBe('');
    await component.copy();
    expect(writeText).not.toHaveBeenCalled();
    expect(
      (
        fixture.nativeElement.querySelector(
          '[data-qa=ai-export-copy-button]',
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });
});
