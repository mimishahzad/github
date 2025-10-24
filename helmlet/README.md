# Helmlet - Helm Template Linter & Formatter

A VSCode extension that automatically lints and formats Helm templates in YAML, TPL, GOTPL, and other formats - even when nested inside other files!

## Features

- **Automatic Helm Template Detection**: Detects Helm templates in `.yaml`, `.yml`, `.tpl`, `.gotpl`, and any file containing `{{ }}` syntax
- **Real-time Linting**: Lint Helm templates as you type with instant feedback
- **Chart Validation**: Validates entire Helm charts using `helm lint`
- **Smart Formatting**: Formats YAML while preserving Helm template syntax
- **Nested Template Support**: Works with templates embedded in any file type

## Requirements

- **Helm CLI**: Install Helm for full linting capabilities
  - [Install Helm](https://helm.sh/docs/intro/install/)
  - The extension will work without Helm but with limited functionality

## Installation

### Option 1: Install from VSIX (once published)
1. Download the `.vsix` file
2. Open VSCode
3. Go to Extensions view (`Ctrl+Shift+X` / `Cmd+Shift+X`)
4. Click the "..." menu and select "Install from VSIX..."

### Option 2: Build from Source

```bash
# Clone the repository
cd helmlet

# Install dependencies
npm install

# Compile the extension
npm run compile

# Package the extension (optional)
npm run package
```

Then press `F5` in VSCode to run the extension in development mode.

## Usage

### Automatic Linting

Helmlet automatically lints your Helm templates:
- On file open
- On file save (configurable)
- As you type (debounced 500ms)

### Commands

Access these commands via the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`):

- **Helmlet: Lint Current File** - Lint the currently open file
- **Helmlet: Format Current File** - Format the currently open file
- **Helmlet: Validate Chart** - Validate the entire Helm chart

### Formatting

Format your Helm templates:
1. Open a Helm template file
2. Run "Format Document" (`Shift+Alt+F` / `Shift+Option+F`)
3. Or enable `helmlet.formatOnSave` in settings

## Configuration

Configure Helmlet in your VSCode settings:

```json
{
  // Enable/disable Helmlet
  "helmlet.enabled": true,

  // Path to helm binary (if not in PATH)
  "helmlet.helmPath": "helm",

  // Lint Helm templates on save
  "helmlet.lintOnSave": true,

  // Format Helm templates on save
  "helmlet.formatOnSave": false,

  // Detect Helm templates nested in other file types
  "helmlet.detectNestedTemplates": true
}
```

## How It Works

### Architecture

Helmlet consists of several modules:

1. **Detector** (`src/detector.ts`)
   - Identifies Helm templates in files
   - Detects templates by file extension (`.tpl`, `.gotpl`, `.helmtpl`)
   - Detects templates by content (files containing `{{ .Values }}`, etc.)
   - Finds Helm chart root directory

2. **Linter** (`src/linter.ts`)
   - Integrates with `helm lint` CLI
   - Parses lint output into VSCode diagnostics
   - Validates template syntax (unmatched delimiters, etc.)
   - Provides real-time error feedback

3. **Formatter** (`src/formatter.ts`)
   - Extracts Helm templates from YAML
   - Formats YAML structure
   - Restores templates in correct positions
   - Preserves template logic

4. **Extension** (`src/extension.ts`)
   - Main entry point
   - Registers commands and providers
   - Handles document events (open, save, change)
   - Coordinates linting and formatting

### Template Detection

Helmlet detects Helm templates in multiple ways:

```typescript
// By file extension
myapp.tpl
deployment.gotpl
service.helmtpl

// By location (templates/ directory)
templates/deployment.yaml
templates/service.yml

// By content (Helm template syntax)
{{ .Values.image.repository }}
{{ include "mychart.fullname" . }}
{{- if .Values.enabled }}
```

### Linting Process

```
1. File saved → Helmlet detects it's a Helm template
2. Find Chart.yaml (walk up directory tree)
3. Run: helm lint /path/to/chart
4. Parse output for errors/warnings
5. Display diagnostics in VSCode
```

### Formatting Process

```
1. Format requested → Extract templates
   {{ .Values.foo }} → __HELM_TEMPLATE_0__

2. Format YAML
   name:__HELM_TEMPLATE_0__ → name: __HELM_TEMPLATE_0__

3. Restore templates
   name: __HELM_TEMPLATE_0__ → name: {{ .Values.foo }}
```

## Examples

### Example 1: Linting a Deployment

**deployment.yaml**
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ include "mychart.fullname" . }}
spec:
  replicas: {{ .Values.replicaCount }}
  template:
    spec:
      containers:
      - name: {{ .Chart.Name }}
        image: {{ .Values.image.repository }}:{{ .Values.image.tag }}
```

Helmlet will:
- Detect this is a Helm template (contains `{{ }}`)
- Find the chart root (walk up to Chart.yaml)
- Run `helm lint` on the chart
- Show any errors inline

### Example 2: Formatting Mixed Content

**Before:**
```yaml
apiVersion: v1
kind: Service
metadata:
name: {{include "mychart.fullname" .}}
labels:
{{- include "mychart.labels" . | nindent 4 }}
spec:
ports:
- port: {{.Values.service.port}}
```

**After formatting:**
```yaml
apiVersion: v1
kind: Service
metadata:
  name: {{ include "mychart.fullname" . }}
  labels:
    {{- include "mychart.labels" . | nindent 4 }}
spec:
  ports:
  - port: {{ .Values.service.port }}
```

## Development

### Project Structure

```
helmlet/
├── src/
│   ├── extension.ts    # Main entry point
│   ├── detector.ts     # Template detection
│   ├── linter.ts       # Helm linting
│   └── formatter.ts    # Template formatting
├── package.json        # Extension manifest
├── tsconfig.json       # TypeScript config
└── webpack.config.js   # Build config
```

### Building

```bash
# Install dependencies
npm install

# Compile TypeScript
npm run compile

# Watch for changes
npm run watch

# Package for distribution
npm run package
```

### Testing

Press `F5` in VSCode to launch the extension in a new window.

### Debugging

1. Set breakpoints in the TypeScript files
2. Press `F5` to start debugging
3. The extension runs in a new VSCode window
4. Debug output appears in the Debug Console

## Common Issues

### "Helm CLI not found"
- Install Helm: https://helm.sh/docs/intro/install/
- Or configure custom path: `"helmlet.helmPath": "/path/to/helm"`

### Formatting breaks templates
- The formatter is conservative and preserves template syntax
- If you encounter issues, disable formatting: `"helmlet.formatOnSave": false`

### Linting doesn't work
- Ensure you're in a Helm chart (Chart.yaml must exist)
- Check that `helm lint` works from command line
- Enable linting: `"helmlet.enabled": true`

## Contributing

Contributions welcome! This extension is open source.

## License

MIT

## Credits

Created with love for the Kubernetes and Helm community!
