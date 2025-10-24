/**
 * Helm Template Formatter
 *
 * This module formats Helm templates while preserving template syntax.
 * The challenge: Helm templates mix YAML with Go templating, so we need to:
 * 1. Extract and preserve template directives
 * 2. Format the YAML structure
 * 3. Restore template directives in their correct positions
 */

import * as vscode from 'vscode';
import * as YAML from 'yaml';

/**
 * Interface for a template placeholder
 */
interface TemplatePlaceholder {
    id: string;
    original: string;
    line?: number;
    column?: number;
}

/**
 * Format a Helm template document
 */
export function formatHelmTemplate(document: vscode.TextDocument): vscode.TextEdit[] {
    const text = document.getText();
    const edits: vscode.TextEdit[] = [];

    try {
        const formatted = formatTemplateText(text);
        if (formatted !== text) {
            const fullRange = new vscode.Range(
                document.positionAt(0),
                document.positionAt(text.length)
            );
            edits.push(vscode.TextEdit.replace(fullRange, formatted));
        }
    } catch (error) {
        vscode.window.showWarningMessage(`Helmlet: Failed to format: ${error}`);
    }

    return edits;
}

/**
 * Format template text
 */
function formatTemplateText(text: string): string {
    // Step 1: Extract template directives and replace with placeholders
    const { cleanedText, placeholders } = extractTemplates(text);

    // Step 2: Try to format as YAML if possible
    let formatted: string;
    try {
        formatted = formatYAML(cleanedText);
    } catch (error) {
        // If YAML parsing fails, just do basic formatting
        formatted = basicFormat(cleanedText);
    }

    // Step 3: Restore template directives
    formatted = restoreTemplates(formatted, placeholders);

    return formatted;
}

/**
 * Extract Helm template directives and replace with placeholders
 */
function extractTemplates(text: string): { cleanedText: string; placeholders: TemplatePlaceholder[] } {
    const placeholders: TemplatePlaceholder[] = [];
    let counter = 0;

    // Match all template directives: {{ ... }}
    const templateRegex = /\{\{[\s\S]*?\}\}/g;

    const cleanedText = text.replace(templateRegex, (match) => {
        const id = `__HELM_TEMPLATE_${counter++}__`;
        placeholders.push({
            id,
            original: match
        });
        return id;
    });

    return { cleanedText, placeholders };
}

/**
 * Restore template directives from placeholders
 */
function restoreTemplates(text: string, placeholders: TemplatePlaceholder[]): string {
    let result = text;

    for (const placeholder of placeholders) {
        // Replace placeholder with original template
        result = result.replace(placeholder.id, placeholder.original);
    }

    return result;
}

/**
 * Format text as YAML
 */
function formatYAML(text: string): string {
    try {
        // Parse YAML (this handles placeholders as regular strings)
        const parsed = YAML.parse(text);

        // If parsing succeeds, stringify with formatting
        return YAML.stringify(parsed, {
            indent: 2,
            lineWidth: 0, // Don't wrap lines
            minContentWidth: 0,
            defaultKeyType: 'PLAIN',
            defaultStringType: 'PLAIN'
        });
    } catch (error) {
        // If YAML parsing fails, return original
        throw error;
    }
}

/**
 * Basic formatting for non-YAML or mixed content
 * This is a fallback when YAML parsing fails
 */
function basicFormat(text: string): string {
    const lines = text.split('\n');
    const formatted: string[] = [];
    let indentLevel = 0;
    const INDENT_SIZE = 2;

    for (let line of lines) {
        const trimmed = line.trim();

        if (!trimmed) {
            formatted.push('');
            continue;
        }

        // Decrease indent for closing braces/brackets
        if (trimmed.startsWith('}') || trimmed.startsWith(']')) {
            indentLevel = Math.max(0, indentLevel - 1);
        }

        // Add indentation
        const indent = ' '.repeat(indentLevel * INDENT_SIZE);
        formatted.push(indent + trimmed);

        // Increase indent for opening braces/brackets
        if (trimmed.endsWith('{') || trimmed.endsWith('[')) {
            indentLevel++;
        }

        // Decrease indent after closing (for same-line close)
        if (trimmed.endsWith('}') || trimmed.endsWith(']')) {
            indentLevel = Math.max(0, indentLevel - 1);
        }
    }

    return formatted.join('\n');
}

/**
 * Format a range of text within a document
 */
export function formatRange(
    document: vscode.TextDocument,
    range: vscode.Range
): vscode.TextEdit[] {
    const text = document.getText(range);
    const formatted = formatTemplateText(text);

    if (formatted !== text) {
        return [vscode.TextEdit.replace(range, formatted)];
    }

    return [];
}

/**
 * Check if formatting should be applied based on settings
 */
export function shouldFormat(document: vscode.TextDocument): boolean {
    const config = vscode.workspace.getConfiguration('helmlet');
    const enabled = config.get('enabled', true);
    const formatOnSave = config.get('formatOnSave', false);

    return enabled && formatOnSave;
}

/**
 * Register the document formatter
 */
export function registerFormatter(): vscode.Disposable[] {
    const disposables: vscode.Disposable[] = [];

    // Register for Helm files
    disposables.push(
        vscode.languages.registerDocumentFormattingEditProvider(
            { scheme: 'file', language: 'helm' },
            {
                provideDocumentFormattingEdits(document: vscode.TextDocument): vscode.TextEdit[] {
                    return formatHelmTemplate(document);
                }
            }
        )
    );

    // Register for YAML files (if they contain Helm templates)
    disposables.push(
        vscode.languages.registerDocumentFormattingEditProvider(
            { scheme: 'file', language: 'yaml' },
            {
                provideDocumentFormattingEdits(document: vscode.TextDocument): vscode.TextEdit[] {
                    const text = document.getText();
                    // Only format if it contains Helm templates
                    if (/\{\{[\s\S]*?\}\}/.test(text)) {
                        return formatHelmTemplate(document);
                    }
                    return [];
                }
            }
        )
    );

    // Register range formatter
    disposables.push(
        vscode.languages.registerDocumentRangeFormattingEditProvider(
            { scheme: 'file', language: 'helm' },
            {
                provideDocumentRangeFormattingEdits(
                    document: vscode.TextDocument,
                    range: vscode.Range
                ): vscode.TextEdit[] {
                    return formatRange(document, range);
                }
            }
        )
    );

    return disposables;
}
