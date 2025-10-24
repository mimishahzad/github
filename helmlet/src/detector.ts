/**
 * Template Detector
 *
 * This module detects Helm templates in various file formats.
 * Helm templates use Go templating syntax: {{ .Values.foo }}
 * They can appear in .yaml, .tpl, .gotpl, or even nested in other files.
 */

import * as vscode from 'vscode';

/**
 * Interface representing a detected template region in a file
 */
export interface TemplateRegion {
    start: number;      // Start position in the document
    end: number;        // End position in the document
    content: string;    // The template content
    isFullFile: boolean; // Whether the entire file is a template
}

/**
 * Check if a file is likely a Helm template based on extension
 */
export function isHelmTemplateFile(uri: vscode.Uri): boolean {
    const filename = uri.fsPath.toLowerCase();

    // Direct Helm template extensions
    if (filename.endsWith('.tpl') ||
        filename.endsWith('.gotpl') ||
        filename.endsWith('.helmtpl')) {
        return true;
    }

    // YAML files in templates/ directory are likely Helm templates
    if (filename.includes('/templates/') && filename.endsWith('.yaml')) {
        return true;
    }

    if (filename.includes('/templates/') && filename.endsWith('.yml')) {
        return true;
    }

    return false;
}

/**
 * Detect Helm template syntax in any text
 * Looks for patterns like:
 * - {{ .Values.foo }}
 * - {{- include "chart.name" . }}
 * - {{ range .Values.items }}
 * - {{/* comments */}}
 */
export function containsHelmTemplate(text: string): boolean {
    // Check for Go template delimiters
    const templatePattern = /\{\{[\s\-]*([^}]+)[\s\-]*\}\}/;

    if (!templatePattern.test(text)) {
        return false;
    }

    // Common Helm template patterns
    const helmPatterns = [
        /\{\{[\s\-]*\.Values\./,           // {{ .Values.* }}
        /\{\{[\s\-]*\.Release\./,          // {{ .Release.* }}
        /\{\{[\s\-]*\.Chart\./,            // {{ .Chart.* }}
        /\{\{[\s\-]*\.Capabilities\./,     // {{ .Capabilities.* }}
        /\{\{[\s\-]*\.Files\./,            // {{ .Files.* }}
        /\{\{[\s\-]*include\s+/,           // {{ include "..." }}
        /\{\{[\s\-]*template\s+/,          // {{ template "..." }}
        /\{\{[\s\-]*range\s+/,             // {{ range ... }}
        /\{\{[\s\-]*if\s+/,                // {{ if ... }}
        /\{\{[\s\-]*with\s+/,              // {{ with ... }}
        /\{\{[\s\-]*define\s+/,            // {{ define "..." }}
        /\{\{[\s\-]*toYaml\s+/,            // {{ toYaml ... }}
        /\{\{[\s\-]*toJson\s+/,            // {{ toJson ... }}
        /\{\{\/\*.*\*\/\}\}/,              // {{/* comments */}}
    ];

    return helmPatterns.some(pattern => pattern.test(text));
}

/**
 * Find all template regions in a document
 * This can detect nested templates or multiple template blocks
 */
export function findTemplateRegions(document: vscode.TextDocument): TemplateRegion[] {
    const text = document.getText();
    const regions: TemplateRegion[] = [];

    // If it's a known Helm template file, treat entire file as a template
    if (isHelmTemplateFile(document.uri)) {
        if (containsHelmTemplate(text)) {
            regions.push({
                start: 0,
                end: text.length,
                content: text,
                isFullFile: true
            });
        }
    } else if (containsHelmTemplate(text)) {
        // For other files, still treat as full file if it contains templates
        // In the future, we could detect specific regions
        regions.push({
            start: 0,
            end: text.length,
            content: text,
            isFullFile: false
        });
    }

    return regions;
}

/**
 * Check if a document should be processed by Helmlet
 */
export function shouldProcessDocument(document: vscode.TextDocument): boolean {
    // Skip non-file schemes (like git:, output:, etc.)
    if (document.uri.scheme !== 'file') {
        return false;
    }

    // Check if it's a Helm template file
    if (isHelmTemplateFile(document.uri)) {
        return true;
    }

    // Check if the content contains Helm templates
    return containsHelmTemplate(document.getText());
}

/**
 * Get the Helm chart root directory for a file
 * Walks up the directory tree to find Chart.yaml
 */
export async function findChartRoot(fileUri: vscode.Uri): Promise<vscode.Uri | undefined> {
    const fs = vscode.workspace.fs;
    let currentDir = vscode.Uri.joinPath(fileUri, '..');

    // Walk up the directory tree (max 10 levels)
    for (let i = 0; i < 10; i++) {
        try {
            const chartYaml = vscode.Uri.joinPath(currentDir, 'Chart.yaml');
            await fs.stat(chartYaml);
            return currentDir; // Found Chart.yaml
        } catch {
            // Chart.yaml not found, go up one level
            const parentDir = vscode.Uri.joinPath(currentDir, '..');
            if (parentDir.fsPath === currentDir.fsPath) {
                break; // Reached filesystem root
            }
            currentDir = parentDir;
        }
    }

    return undefined;
}
