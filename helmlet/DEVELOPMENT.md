# Helmlet Development Guide

This guide explains how VSCode extensions work and how to develop Helmlet.

## Understanding VSCode Extensions

### What is a VSCode Extension?

A VSCode extension is a plugin that adds functionality to Visual Studio Code. Extensions can:
- Add new languages
- Provide linting and diagnostics
- Format code
- Add commands and UI elements
- And much more!

### Extension Anatomy

Every VSCode extension has these key parts:

#### 1. `package.json` - The Manifest

This tells VSCode about your extension:

```json
{
  "name": "helmlet",                    // Extension ID
  "displayName": "Helmlet",             // Display name in marketplace
  "main": "./dist/extension.js",        // Entry point
  "activationEvents": [...],            // When to activate
  "contributes": {                      // What you contribute to VSCode
    "commands": [...],                  // Commands
    "languages": [...],                 // Language support
    "configuration": [...]              // Settings
  }
}
```

**Key concepts:**
- `activationEvents`: When your extension loads (e.g., when a YAML file opens)
- `contributes`: What features you add to VSCode
- `main`: Path to your compiled JavaScript entry point

#### 2. `src/extension.ts` - The Entry Point

This is where your code starts:

```typescript
export function activate(context: vscode.ExtensionContext) {
    // Called when extension activates
    // Register commands, providers, listeners
}

export function deactivate() {
    // Called when extension deactivates
    // Clean up resources
}
```

**Important:**
- `activate()` is called once when your extension loads
- Register all commands and providers in `activate()`
- Return a Promise if you need to do async setup

#### 3. Providers

Providers are how you add functionality:

**Document Formatter Provider:**
```typescript
vscode.languages.registerDocumentFormattingEditProvider(
    { language: 'helm' },
    {
        provideDocumentFormattingEdits(document) {
            // Return array of TextEdit objects
            return [vscode.TextEdit.replace(range, newText)];
        }
    }
);
```

**Diagnostic Provider:**
```typescript
const diagnosticCollection = vscode.languages.createDiagnosticCollection('helmlet');

// Add diagnostics to a document
diagnosticCollection.set(document.uri, [
    new vscode.Diagnostic(range, 'Error message', vscode.DiagnosticSeverity.Error)
]);
```

## Helmlet Architecture

### Module Breakdown

#### `detector.ts` - Template Detection

**Purpose:** Identify Helm templates in files

**Key functions:**
- `isHelmTemplateFile(uri)` - Check if file is a Helm template by extension
- `containsHelmTemplate(text)` - Check if text contains Helm syntax
- `findChartRoot(uri)` - Find Chart.yaml by walking up directory tree

**How it works:**
```typescript
// 1. Check file extension
if (filename.endsWith('.tpl')) return true;

// 2. Check file location
if (filename.includes('/templates/')) return true;

// 3. Check content
if (/\{\{[\s\-]*\.Values\./.test(text)) return true;
```

#### `linter.ts` - Helm Linting

**Purpose:** Run `helm lint` and show diagnostics

**Key functions:**
- `lintFile(document)` - Lint a single file
- `lintChart(chartRoot)` - Lint entire chart
- `validateTemplateSyntax(document)` - Quick syntax validation

**How it works:**
```typescript
// 1. Find chart root
const chartRoot = await findChartRoot(document.uri);

// 2. Run helm lint
const output = await runHelmLint(chartRoot);

// 3. Parse output
const issues = parseHelmLintOutput(output);

// 4. Show diagnostics
diagnosticCollection.set(uri, diagnostics);
```

#### `formatter.ts` - Template Formatting

**Purpose:** Format YAML while preserving Helm templates

**Key functions:**
- `formatHelmTemplate(document)` - Format entire document
- `extractTemplates(text)` - Extract `{{ }}` into placeholders
- `restoreTemplates(text, placeholders)` - Restore templates

**How it works:**
```typescript
// 1. Extract templates
// "name: {{ .Values.name }}" → "name: __HELM_TEMPLATE_0__"

// 2. Format YAML
const formatted = YAML.stringify(YAML.parse(cleaned));

// 3. Restore templates
// "name: __HELM_TEMPLATE_0__" → "name: {{ .Values.name }}"
```

#### `extension.ts` - Main Entry Point

**Purpose:** Coordinate everything

**What it does:**
- Registers all commands
- Registers formatters
- Sets up event listeners
- Handles user interactions

## Development Workflow

### 1. Setup

```bash
# Install dependencies
npm install

# Install VSCode extension types
npm install --save-dev @types/vscode
```

### 2. Development

**Run in debug mode:**
1. Open `helmlet` folder in VSCode
2. Press `F5` to launch Extension Development Host
3. A new VSCode window opens with your extension loaded
4. Open a Helm template file to test

**Watch for changes:**
```bash
npm run watch
```

This recompiles TypeScript automatically. You still need to reload the extension:
- Press `Ctrl+R` / `Cmd+R` in the Extension Development Host window

### 3. Debugging

**Set breakpoints:**
1. Open a `.ts` file (e.g., `extension.ts`)
2. Click in the gutter to set a breakpoint
3. Press `F5` to start debugging
4. Trigger your code (e.g., run a command)
5. VSCode pauses at breakpoint

**View output:**
- Debug Console: See `console.log()` output
- Output panel: Select "Helmlet" from dropdown

**Common debugging tips:**
```typescript
// Log to Debug Console
console.log('Extension activated');

// Show message to user
vscode.window.showInformationMessage('Hello!');

// Log errors
console.error('Error:', error);
```

### 4. Testing

**Manual testing:**
1. Press `F5` to launch extension
2. Create a test Helm chart:
   ```bash
   mkdir test-chart
   cd test-chart
   helm create mychart
   ```
3. Open `mychart/templates/deployment.yaml`
4. Test linting and formatting

**Automated testing:**
- TODO: Add test suite with `@vscode/test-electron`

## Common Extension Patterns

### Pattern 1: Register a Command

```typescript
const command = vscode.commands.registerCommand('helmlet.myCommand', async () => {
    // Your code here
    vscode.window.showInformationMessage('Command executed!');
});

context.subscriptions.push(command);
```

### Pattern 2: Listen to Document Events

```typescript
vscode.workspace.onDidSaveTextDocument(async (document) => {
    // Called when any document is saved
    await lintFile(document);
});
```

### Pattern 3: Read Configuration

```typescript
const config = vscode.workspace.getConfiguration('helmlet');
const enabled = config.get('enabled', true);
```

### Pattern 4: Show Progress

```typescript
await vscode.window.withProgress({
    location: vscode.ProgressLocation.Notification,
    title: 'Processing...',
}, async (progress) => {
    progress.report({ increment: 50, message: 'Halfway there' });
    // Do work
});
```

## Extending Helmlet

### Add a New Feature

**Example: Add "Render Template" command**

1. **Add command to `package.json`:**
```json
{
  "command": "helmlet.renderTemplate",
  "title": "Helmlet: Render Template"
}
```

2. **Create new module `src/renderer.ts`:**
```typescript
import { exec } from 'child_process';

export async function renderTemplate(file: string): Promise<string> {
    return new Promise((resolve, reject) => {
        exec(`helm template ${file}`, (error, stdout) => {
            if (error) reject(error);
            else resolve(stdout);
        });
    });
}
```

3. **Register command in `src/extension.ts`:**
```typescript
import { renderTemplate } from './renderer';

const renderCommand = vscode.commands.registerCommand(
    'helmlet.renderTemplate',
    async () => {
        const editor = vscode.window.activeTextEditor;
        const rendered = await renderTemplate(editor.document.uri.fsPath);
        // Show rendered output
    }
);
context.subscriptions.push(renderCommand);
```

## Publishing

### 1. Package

```bash
npm install -g vsce
vsce package
```

This creates `helmlet-0.1.0.vsix`

### 2. Test Package

```bash
code --install-extension helmlet-0.1.0.vsix
```

### 3. Publish to Marketplace

```bash
vsce publish
```

**Requirements:**
- Microsoft account
- Azure DevOps Personal Access Token
- Update `publisher` in `package.json`

## Resources

- [VSCode Extension API](https://code.visualstudio.com/api)
- [Extension Guides](https://code.visualstudio.com/api/extension-guides/overview)
- [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
- [Helm Documentation](https://helm.sh/docs/)

## Tips & Tricks

### Performance

- Debounce frequent operations (like typing)
- Use `withProgress()` for long operations
- Don't block the UI thread

### User Experience

- Show clear error messages
- Provide progress feedback
- Make features configurable
- Handle edge cases gracefully

### Debugging

- Use `console.log()` liberally
- Check the Output panel
- Test with real Helm charts
- Handle errors with try/catch

## Next Steps

Ideas for future enhancements:

1. **Syntax Highlighting** - Add TextMate grammar for Helm templates
2. **Auto-completion** - Suggest Helm functions and values
3. **Hover Information** - Show documentation on hover
4. **Template Rendering** - Preview rendered templates
5. **Values Validation** - Validate against values.yaml schema
6. **Chart Testing** - Integrate `helm test`

Happy coding! 🚀
