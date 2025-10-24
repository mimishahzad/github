/**
 * Helm Linter
 *
 * This module integrates with the Helm CLI to provide linting capabilities.
 * It runs `helm lint` on charts and parses the output into VSCode diagnostics.
 */

import * as vscode from 'vscode';
import * as cp from 'child_process';
import * as path from 'path';
import { findChartRoot } from './detector';

/**
 * Diagnostic collection for Helm lint errors
 */
export const diagnosticCollection = vscode.languages.createDiagnosticCollection('helmlet');

/**
 * Interface for Helm lint issues
 */
interface HelmLintIssue {
    severity: 'ERROR' | 'WARNING' | 'INFO';
    path: string;
    message: string;
    line?: number;
}

/**
 * Get the configured Helm binary path from settings
 */
function getHelmPath(): string {
    const config = vscode.workspace.getConfiguration('helmlet');
    return config.get('helmPath', 'helm');
}

/**
 * Check if Helm is installed and accessible
 */
export async function checkHelmInstalled(): Promise<boolean> {
    return new Promise((resolve) => {
        const helmPath = getHelmPath();
        cp.exec(`${helmPath} version`, (error) => {
            resolve(!error);
        });
    });
}

/**
 * Run helm lint on a chart directory
 */
async function runHelmLint(chartPath: string): Promise<string> {
    return new Promise((resolve, reject) => {
        const helmPath = getHelmPath();
        const command = `${helmPath} lint "${chartPath}"`;

        cp.exec(command, { cwd: chartPath }, (error, stdout, stderr) => {
            // helm lint returns non-zero exit code if there are errors,
            // but we still want to parse the output
            if (stdout || stderr) {
                resolve(stdout + stderr);
            } else if (error) {
                reject(error);
            } else {
                resolve('');
            }
        });
    });
}

/**
 * Parse helm lint output into structured issues
 *
 * Example helm lint output:
 * ==> Linting mychart
 * [ERROR] templates/deployment.yaml: object name does not conform to Kubernetes naming requirements
 * [WARNING] templates/service.yaml: line 10: field "port" is required
 */
function parseHelmLintOutput(output: string, chartRoot: string): HelmLintIssue[] {
    const issues: HelmLintIssue[] = [];
    const lines = output.split('\n');

    for (const line of lines) {
        // Match pattern: [SEVERITY] path: message
        const match = line.match(/\[(ERROR|WARNING|INFO)\]\s+([^:]+):\s*(.+)/);
        if (match) {
            const [, severity, filePath, message] = match;

            // Try to extract line number from message
            const lineMatch = message.match(/line (\d+)/);
            const lineNumber = lineMatch ? parseInt(lineMatch[1], 10) : undefined;

            issues.push({
                severity: severity as 'ERROR' | 'WARNING' | 'INFO',
                path: filePath.trim(),
                message: message.trim(),
                line: lineNumber
            });
        }
    }

    return issues;
}

/**
 * Convert Helm lint issues to VSCode diagnostics
 */
function issuesToDiagnostics(issues: HelmLintIssue[], chartRoot: string): Map<string, vscode.Diagnostic[]> {
    const diagnosticsMap = new Map<string, vscode.Diagnostic[]>();

    for (const issue of issues) {
        // Resolve the file path relative to chart root
        const filePath = path.isAbsolute(issue.path)
            ? issue.path
            : path.join(chartRoot, issue.path);

        // Create diagnostic
        const line = issue.line ? issue.line - 1 : 0; // VSCode uses 0-based line numbers
        const range = new vscode.Range(line, 0, line, Number.MAX_VALUE);

        let severity: vscode.DiagnosticSeverity;
        switch (issue.severity) {
            case 'ERROR':
                severity = vscode.DiagnosticSeverity.Error;
                break;
            case 'WARNING':
                severity = vscode.DiagnosticSeverity.Warning;
                break;
            case 'INFO':
                severity = vscode.DiagnosticSeverity.Information;
                break;
        }

        const diagnostic = new vscode.Diagnostic(range, issue.message, severity);
        diagnostic.source = 'helmlet';

        // Add to map
        if (!diagnosticsMap.has(filePath)) {
            diagnosticsMap.set(filePath, []);
        }
        diagnosticsMap.get(filePath)!.push(diagnostic);
    }

    return diagnosticsMap;
}

/**
 * Lint a Helm chart and update diagnostics
 */
export async function lintChart(chartRoot: vscode.Uri): Promise<void> {
    try {
        const output = await runHelmLint(chartRoot.fsPath);
        const issues = parseHelmLintOutput(output, chartRoot.fsPath);
        const diagnosticsMap = issuesToDiagnostics(issues, chartRoot.fsPath);

        // Clear old diagnostics for this chart
        diagnosticCollection.clear();

        // Set new diagnostics
        for (const [filePath, diagnostics] of diagnosticsMap) {
            const uri = vscode.Uri.file(filePath);
            diagnosticCollection.set(uri, diagnostics);
        }

    } catch (error) {
        vscode.window.showErrorMessage(`Helmlet: Failed to lint chart: ${error}`);
    }
}

/**
 * Lint a single file by finding its chart root and linting the chart
 */
export async function lintFile(document: vscode.TextDocument): Promise<void> {
    const config = vscode.workspace.getConfiguration('helmlet');
    const enabled = config.get('enabled', true);

    if (!enabled) {
        return;
    }

    // Find chart root
    const chartRoot = await findChartRoot(document.uri);
    if (!chartRoot) {
        // Not in a Helm chart, just validate template syntax
        await validateTemplateSyntax(document);
        return;
    }

    // Lint the entire chart
    await lintChart(chartRoot);
}

/**
 * Validate template syntax without running helm lint
 * This provides quick feedback for syntax errors
 */
async function validateTemplateSyntax(document: vscode.TextDocument): Promise<void> {
    const diagnostics: vscode.Diagnostic[] = [];
    const text = document.getText();

    // Check for unmatched template delimiters
    const openCount = (text.match(/\{\{/g) || []).length;
    const closeCount = (text.match(/\}\}/g) || []).length;

    if (openCount !== closeCount) {
        const range = new vscode.Range(0, 0, 0, Number.MAX_VALUE);
        const diagnostic = new vscode.Diagnostic(
            range,
            `Unmatched template delimiters: ${openCount} opening {{ vs ${closeCount} closing }}`,
            vscode.DiagnosticSeverity.Error
        );
        diagnostic.source = 'helmlet';
        diagnostics.push(diagnostic);
    }

    // Check for common template errors
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        // Check for unterminated strings in templates
        const templateMatches = line.matchAll(/\{\{[^}]*\}\}/g);
        for (const match of templateMatches) {
            const content = match[0];
            const quotes = (content.match(/"/g) || []).length;
            if (quotes % 2 !== 0) {
                const range = new vscode.Range(i, match.index || 0, i, (match.index || 0) + content.length);
                const diagnostic = new vscode.Diagnostic(
                    range,
                    'Unterminated string in template',
                    vscode.DiagnosticSeverity.Error
                );
                diagnostic.source = 'helmlet';
                diagnostics.push(diagnostic);
            }
        }
    }

    diagnosticCollection.set(document.uri, diagnostics);
}

/**
 * Clear diagnostics for a document
 */
export function clearDiagnostics(document: vscode.TextDocument): void {
    diagnosticCollection.delete(document.uri);
}
