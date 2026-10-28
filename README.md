# NgRx Inspector — Chrome DevTools Extension

A lightweight Chrome DevTools extension for real-time inspection of NgRx actions and state changes in Angular applications.

Designed as a simple, fast, and NgRx-native tool.

## Features

- Live stream of dispatched NgRx actions
- Action payloads and state snapshots
- State diffs with array change and move detection
- Search and configurable action prefix filters
- Pinnable paths in the state tree
- Capture pauses while the inspector panel is hidden
- Copy for AI V1: scenario, bounded action history and a ready-to-use IDE prompt

## Installation

[Install from Chrome Web Store](https://chromewebstore.google.com/detail/ngrx-inspector/bmhafdgiifbmjgdpmbicgcfjglmcmlma?hl=ru&utm_source=ext_sidebar)

## Connecting Your Angular App

Install the companion bridge library:

```bash
npm install ngrx-inspector
```

Register the provider:

```ts
import { provideNgRxInspector } from "ngrx-inspector";

bootstrapApplication(AppComponent, {
  providers: [provideNgRxInspector()],
});
```

Open Chrome DevTools and select **NgRx Inspector**.

## Copy for AI · V1

Use **Copy for AI** to investigate a recorded interaction with an AI agent in your IDE:

1. Open NgRx Inspector, clear history if needed, and reproduce the interaction while keeping the panel visible.
2. Click **Copy for AI** and optionally describe your actions, expected behavior, and the symptom.
3. Review the prompt and JSON. Uncheck **Include action payloads** to omit payload data.
4. Click **Copy**, then paste into your AI agent with the inspected application's repository open.

The agent is asked to find dispatch sites, effects and reducers, distinguish confirmed problems from hypotheses, and provide verification steps before changing code. It should respond in the language of the scenario description, or in English when the description is empty.

This first version exports all retained events, independently of search and prefix filters. History is limited to 200 records; the dialog shows the number of evicted events. Opening the dialog freezes that capture. Reopen it to include later events. Clearing history or navigating the inspected page closes the dialog.

The export includes relative timestamps and bounded summaries of changed state paths. Full state values are excluded. Payloads and summaries have size/work limits, prioritize recent events and explicitly mark incomplete data. Capture gaps are recorded; unchanged state and repeated actions do not automatically indicate a bug. If automatic clipboard access fails, select and copy the preview.

Preparation runs locally when the dialog opens. The extension does not call an AI provider or save scenario text. Payloads may contain application data; review it before passing the text to an IDE agent. The total output is limited to 256 KiB. If mandatory metadata exceeds the limit, record a shorter interaction. AI analysis depends on the captured data and available source code.

## Author

[Lev Alefirenko](https://www.linkedin.com/in/lev-alefirenko)
