/**
 * Helmlet - Helm Template Linter & Formatter
 *
 * Main extension entry point.
 *
 * HOW VSCODE EXTENSIONS WORK:
 * 1. VSCode calls the `activate` function when the extension is loaded
 * 2. We register commands, providers, and event listeners
 * 3. VSCode calls our providers when needed (e.g., on save, on format request)
 * 4. VSCode calls `deactivate` when the extension is unloaded
 */

import * as vscode from 'vscode';
import { shouldProcessDocument, findChartRoot, isHelmTemplateFile } from './detector';
import { lintFile, lintChart, clearDiagnostics, checkHelmInstalled, diagnosticCollection } from './linter';
import { registerFormatter, shouldFormat } from './formatter';

/**
 * This function is called when your extension is activated.
 * Activation events are defined in package.json (activationEvents).
 *
 * For Helmlet, we activate on:
 * - Opening YAML files
 * - Opening Helm template files
 */
export async function activate(context: vscode.ExtensionContext) {
    console.log('Helmlet is now active!');

    // Check if Helm is installed
    const helmInstalled = await checkHelmInstalled();
    if (!helmInstalled) {
        const choice = await vscode.window.showWarningMessage(
            'Helmlet: Helm CLI not found. Install Helm for full linting capabilities.',
            'Open Helm Docs',
            'Dismiss'
        );
        if (choice === 'Open Helm Docs') {
            vscode.env.openExternal(vscode.Uri.parse('https://helm.sh/docs/intro/install/'));
        }
    }

    // Register formatter providers
    const formatterDisposables = registerFormatter();
    context.subscriptions.push(...formatterDisposables);

    // Register commands
    registerCommands(context);

    // Register event listeners
    registerEventListeners(context);

    // Show welcome message on first activation
    const hasShownWelcome = context.globalState.get('helmlet.hasShownWelcome', false);
    if (!hasShownWelcome) {
        vscode.window.showInformationMessage(
            'Helmlet activated! Use "Helmlet: Lint Current File" to get started.',
            'Got it'
        );
        context.globalState.update('helmlet.hasShownWelcome', true);
    }

    // Lint all open Helm files
    for (const document of vscode.workspace.textDocuments) {
        if (shouldProcessDocument(document)) {
            await lintFile(document);
        }
    }
}

/**
 * Register all extension commands
 */
function registerCommands(context: vscode.ExtensionContext) {
    // Command: Lint current file
    const lintCommand = vscode.commands.registerCommand('helmlet.lintCurrentFile', async () => {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showWarningMessage('No active editor');
            return;
        }

        const document = editor.document;
        if (!shouldProcessDocument(document)) {
            vscode.window.showWarningMessage('Current file is not a Helm template');
            return;
        }

        await vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: 'Linting Helm template...',
            cancellable: false
        }, async () => {
            await lintFile(document);
        });

        vscode.window.showInformationMessage('Helm template linted successfully!');
    });
    context.subscriptions.push(lintCommand);

    // Command: Format current file
    const formatCommand = vscode.commands.registerCommand('helmlet.formatCurrentFile', async () => {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showWarningMessage('No active editor');
            return;
        }

        const document = editor.document;
        if (!shouldProcessDocument(document)) {
            vscode.window.showWarningMessage('Current file is not a Helm template');
            return;
        }

        await vscode.commands.executeCommand('editor.action.formatDocument');
    });
    context.subscriptions.push(formatCommand);

    // Command: Validate entire Helm chart
    const validateChartCommand = vscode.commands.registerCommand('helmlet.validateChart', async () => {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showWarningMessage('No active editor');
            return;
        }

        const chartRoot = await findChartRoot(editor.document.uri);
        if (!chartRoot) {
            vscode.window.showWarningMessage('Not inside a Helm chart (no Chart.yaml found)');
            return;
        }

        await vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: 'Validating Helm chart...',
            cancellable: false
        }, async () => {
            await lintChart(chartRoot);
        });

        vscode.window.showInformationMessage('Helm chart validated!');
    });
    context.subscriptions.push(validateChartCommand);
}

/**
 * Register event listeners for document changes
 */
function registerEventListeners(context: vscode.ExtensionContext) {
    // Listen for document opens
    context.subscriptions.push(
        vscode.workspace.onDidOpenTextDocument(async (document) => {
            if (shouldProcessDocument(document)) {
                await lintFile(document);
            }
        })
    );

    // Listen for document saves
    context.subscriptions.push(
        vscode.workspace.onDidSaveTextDocument(async (document) => {
            const config = vscode.workspace.getConfiguration('helmlet');
            const lintOnSave = config.get('lintOnSave', true);

            if (shouldProcessDocument(document) && lintOnSave) {
                await lintFile(document);
            }
        })
    );

    // Listen for document changes (real-time linting - debounced)
    let lintTimeout: NodeJS.Timeout | undefined;
    context.subscriptions.push(
        vscode.workspace.onDidChangeTextDocument((event) => {
            const document = event.document;

            if (!shouldProcessDocument(document)) {
                return;
            }

            // Debounce: wait 500ms after last change before linting
            if (lintTimeout) {
                clearTimeout(lintTimeout);
            }

            lintTimeout = setTimeout(async () => {
                await lintFile(document);
            }, 500);
        })
    );

    // Listen for document closes (clear diagnostics)
    context.subscriptions.push(
        vscode.workspace.onDidCloseTextDocument((document) => {
            clearDiagnostics(document);
        })
    );

    // Listen for configuration changes
    context.subscriptions.push(
        vscode.workspace.onDidChangeConfiguration((event) => {
            if (event.affectsConfiguration('helmlet')) {
                // Re-lint all open documents with new settings
                for (const document of vscode.workspace.textDocuments) {
                    if (shouldProcessDocument(document)) {
                        lintFile(document);
                    }
                }
            }
        })
    );
}

/**
 * This function is called when your extension is deactivated.
 * Clean up resources here.
 */
export function deactivate() {
    // Clear all diagnostics
    diagnosticCollection.clear();
    diagnosticCollection.dispose();
}
