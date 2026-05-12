import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs-extra';
import JSZip = require('jszip');

const WPPACKAGER_FILE = '.wppackagerignore';

let myStatusBarItem: vscode.StatusBarItem;
let outputChannel: vscode.OutputChannel;

function log(message: string) {
    if (!outputChannel) {
        outputChannel = vscode.window.createOutputChannel("WP Theme Packager");
    }
    outputChannel.appendLine(`[${new Date().toLocaleTimeString()}] ${message}`);
}

export function activate(context: vscode.ExtensionContext) {
    log('Extension "wp-theme-packager" is now active!');

    myStatusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 1000);
    myStatusBarItem.command = 'wpThemePackager.showMenu';
    myStatusBarItem.text = `$(package) WP Packager`;
    myStatusBarItem.tooltip = 'Click to package your WordPress theme';

    context.subscriptions.push(myStatusBarItem);

    checkWorkspaceAndToggleStatusBar();

    context.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => {
        checkWorkspaceAndToggleStatusBar();
    }));

    let disposable = vscode.commands.registerCommand('wpThemePackager.showMenu', async () => {
        const options: vscode.QuickPickItem[] = [
            { label: 'Package Theme (Zip)', description: 'Package as zip in ../version/', detail: 'zip' },
            { label: 'Backup Theme (Copy)', description: 'Copy all files to backup destination', detail: 'copy' },
            { label: 'Configure Extension', description: 'Open extension settings', detail: 'config' },
            { label: 'Open Backup Folder', description: 'Open the backup destination folder', detail: 'open_backup_dir' },
            { label: 'Open Versions Folder', description: 'Open the zip storage folder', detail: 'open_versions_dir' }
        ];

        const selection = await vscode.window.showQuickPick(options, {
            placeHolder: 'Select an action'
        });

        if (selection) {
            handleSelection(selection, context);
        }
    });

    context.subscriptions.push(disposable);
}

async function handleSelection(selection: vscode.QuickPickItem, context: vscode.ExtensionContext) {
    switch (selection.detail) {
        case 'zip':
            await packageTheme();
            break;
        case 'copy':
            await backupTheme();
            break;
        case 'config': {
            const themeInfo = await getThemeInfo();
            if (themeInfo) {
                SettingsPanel.createOrShow(context.extensionUri, themeInfo.rootPath, themeInfo.themeName);
            }
            break;
        }
        case 'open_backup_dir':
            await openBackupFolder();
            break;
        case 'open_versions_dir':
            await openVersionsFolder();
            break;
    }
}

class SettingsPanel {
    private static _panels = new Map<string, SettingsPanel>();
    private readonly _panel: vscode.WebviewPanel;
    private readonly _rootPath: string;
    private readonly _themeName: string;
    private _disposables: vscode.Disposable[] = [];

    private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri, rootPath: string, themeName: string) {
        this._panel = panel;
        this._rootPath = rootPath;
        this._themeName = themeName;
        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
        this._setWebviewMessageListener(this._panel.webview);
        this._loadAndRender();
    }

    private async _loadAndRender() {
        this._panel.webview.html = await this._getHtmlForWebview(this._panel.webview);
    }

    public static createOrShow(extensionUri: vscode.Uri, rootPath: string, themeName: string) {
        const existing = SettingsPanel._panels.get(rootPath);
        if (existing) {
            existing._panel.reveal();
            return;
        }

        const panel = vscode.window.createWebviewPanel(
            'wpPackagerSettings',
            `WP Packager — ${themeName}`,
            vscode.ViewColumn.Active,
            { enableScripts: true }
        );

        const instance = new SettingsPanel(panel, extensionUri, rootPath, themeName);
        SettingsPanel._panels.set(rootPath, instance);
    }

    private _setWebviewMessageListener(webview: vscode.Webview) {
        webview.onDidReceiveMessage(async (message) => {
            const config = vscode.workspace.getConfiguration('wpThemePackager');
            switch (message.command) {
                case 'save':
                    log('Saving configuration...');
                    await config.update('outputDir', message.settings.outputDir, vscode.ConfigurationTarget.Global);
                    await config.update('alwaysReplace', message.settings.alwaysReplace, vscode.ConfigurationTarget.Global);
                    await config.update('autoBackupAfterZip', message.settings.autoBackupAfterZip, vscode.ConfigurationTarget.Global);
                    await config.update('excludeFiles', message.settings.excludeFiles, vscode.ConfigurationTarget.Global);
                    await config.update('backupDir', message.settings.backupDir, vscode.ConfigurationTarget.Global);
                    log('Configuration saved successfully.');
                    vscode.window.showInformationMessage('Configuration saved!');
                    break;
                case 'browseOutput':
                    const uriOut = await vscode.window.showOpenDialog({
                        canSelectFolders: true, canSelectFiles: false, canSelectMany: false, openLabel: 'Select Output Directory'
                    });
                    if (uriOut && uriOut.length > 0) webview.postMessage({ command: 'selectedPathOutput', path: uriOut[0].fsPath });
                    break;
                case 'browseBackup':
                    const uriBackup = await vscode.window.showOpenDialog({
                        canSelectFolders: true, canSelectFiles: false, canSelectMany: false, openLabel: 'Select Backup Directory'
                    });
                    if (uriBackup && uriBackup.length > 0) webview.postMessage({ command: 'selectedPathBackup', path: uriBackup[0].fsPath });
                    break;
                case 'openKeybindings':
                    await vscode.commands.executeCommand('workbench.action.openGlobalKeybindings', 'wpThemePackager.showMenu');
                    break;
                case 'openIgnoreFile': {
                    const filePath = path.join(this._rootPath, WPPACKAGER_FILE);
                    if (!await fs.pathExists(filePath)) {
                        await fs.writeFile(filePath, '# Project-specific exclusions — one entry per line\n# Slashes are optional: "src" and "/src/" work the same\n', 'utf8');
                        log(`Created ${WPPACKAGER_FILE} at ${filePath}`);
                    }
                    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(filePath));
                    await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
                    break;
                }
            }
        }, null, this._disposables);
    }

    private async _getHtmlForWebview(webview: vscode.Webview) {
        const config = vscode.workspace.getConfiguration('wpThemePackager');
        const outputDir = config.get<string>('outputDir') || '';
        const alwaysReplace = config.get<boolean>('alwaysReplace') || false;
        const autoBackupAfterZip = config.get<boolean>('autoBackupAfterZip') || false;
        const backupDir = config.get<string>('backupDir') || '';
        const excludeFiles = config.get<string[]>('excludeFiles') || [];

        const nonce = getNonce();

        return `<!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>WP Packager Settings</title>
            <style>
                body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); padding: 20px; }
                .field { margin-bottom: 20px; }
                label { display: block; font-weight: bold; margin-bottom: 5px; }
                input[type="text"] { width: 100%; padding: 8px; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border); }
                button { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 8px 16px; cursor: pointer; border-radius: 2px; }
                button:hover { background: var(--vscode-button-hoverBackground); }
                .checkbox-group { display: flex; align-items: center; gap: 10px; }
                .tag-input { display: flex; flex-wrap: wrap; gap: 5px; border: 1px solid var(--vscode-input-border); padding: 5px; background: var(--vscode-input-background); }
                .tag { background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); padding: 2px 8px; border-radius: 10px; display: flex; align-items: center; gap: 5px; }
                .tag.project-tag { background: #005a9e; }
                .tag span { cursor: pointer; font-weight: bold; }
                .footer { margin-top: 30px; display: flex; gap: 10px; }
                code { background: var(--vscode-textCodeBlock-background); padding: 2px 5px; border-radius: 3px; font-family: monospace; }
                .info-box { background: var(--vscode-textBlockQuote-background); padding: 10px; border-left: 3px solid var(--vscode-textBlockQuote-border); margin-bottom: 20px; }
            </style>
        </head>
        <body>
            <h1>WordPress Theme Packager Settings <span style="font-weight: normal; color: var(--vscode-descriptionForeground);">— ${this._themeName}</span></h1>
            
            <div class="field">
                <label>Output Directory (Zip Storage)</label>
                <div style="display:flex; gap: 10px;">
                    <input type="text" id="outputDir" value="${outputDir}" placeholder="Default: ../version/">
                    <button id="browseBtnOutput">Browse</button>
                </div>
            </div>

            <div class="field">
                <label>Backup Directory (Copy Destination i.e. LocalWP folder)</label>
                <div style="display:flex; gap: 10px;">
                    <input type="text" id="backupDir" value="${backupDir}" placeholder="e.g. /path/to/localwp/site/app/public/wp-content/themes">
                    <button id="browseBtnBackup">Browse</button>
                </div>
            </div>

            <div class="field checkbox-group">
                <input type="checkbox" id="alwaysReplace" ${alwaysReplace ? 'checked' : ''}>
                <label for="alwaysReplace">Always Replace Existing Versions (No Confirmation)</label>
            </div>

            <div class="field checkbox-group">
                <input type="checkbox" id="autoBackupAfterZip" ${autoBackupAfterZip ? 'checked' : ''}>
                <label for="autoBackupAfterZip">Automatically backup (copy) theme after zipping</label>
            </div>

            <div class="field">
                <label>Global Files & Folders to Exclude</label>
                <div id="excludeContainer" class="tag-input"></div>
                <div style="margin-top: 10px; display: flex; gap: 5px;">
                    <input type="text" id="newExclude" placeholder="Add file/folder to ignore globally..." style="flex: 1;">
                    <button id="addExcludeBtn">Add Global</button>
                </div>
            </div>

            <div class="field">
                <label>Project-Specific Files & Folders to Exclude</label>
                <p style="margin: 0 0 10px; color: var(--vscode-descriptionForeground); font-size: 0.9em;">
                    Exclusions are stored in <code>.wppackagerignore</code> at the root of this project — one entry per line.
                </p>
                <button id="openIgnoreFileBtn">Open .wppackagerignore</button>
            </div>

            <div class="info-box">
                <label>Keyboard Shortcut</label>
                <p>Default shortcut: <code>Alt + W</code></p>
                <button id="changeShortcutBtn" style="background: transparent; border: 1px solid var(--vscode-button-background); color: var(--vscode-foreground); padding: 5px 10px;">Change Shortcut</button>
            </div>

            <div class="footer">
                <button id="saveBtn">Save Configuration</button>
            </div>

            <script nonce="${nonce}">
                const vscode = acquireVsCodeApi();
                let excludes = ${JSON.stringify(excludeFiles)};

                function renderTags(containerId, arr) {
                    const container = document.getElementById(containerId);
                    container.innerHTML = '';
                    arr.forEach((ex, index) => {
                        const tag = document.createElement('div');
                        tag.className = 'tag';
                        const text = document.createTextNode(ex + ' ');
                        tag.appendChild(text);
                        const removeBtn = document.createElement('span');
                        removeBtn.textContent = '×';
                        removeBtn.addEventListener('click', () => {
                            arr.splice(index, 1);
                            renderTags(containerId, arr);
                        });
                        tag.appendChild(removeBtn);
                        container.appendChild(tag);
                    });
                }

                document.getElementById('addExcludeBtn').addEventListener('click', () => {
                    const input = document.getElementById('newExclude');
                    if (input.value.trim()) { excludes.push(input.value.trim()); input.value = ''; renderTags('excludeContainer', excludes); }
                });

                document.getElementById('browseBtnOutput').addEventListener('click', () => vscode.postMessage({ command: 'browseOutput' }));
                document.getElementById('browseBtnBackup').addEventListener('click', () => vscode.postMessage({ command: 'browseBackup' }));
                document.getElementById('changeShortcutBtn').addEventListener('click', () => vscode.postMessage({ command: 'openKeybindings' }));
                document.getElementById('openIgnoreFileBtn').addEventListener('click', () => vscode.postMessage({ command: 'openIgnoreFile' }));

                document.getElementById('saveBtn').addEventListener('click', () => {
                    vscode.postMessage({
                        command: 'save',
                        settings: {
                            outputDir: document.getElementById('outputDir').value,
                            alwaysReplace: document.getElementById('alwaysReplace').checked,
                            autoBackupAfterZip: document.getElementById('autoBackupAfterZip').checked,
                            backupDir: document.getElementById('backupDir').value,
                            excludeFiles: excludes
                        }
                    });
                });

                window.addEventListener('message', event => {
                    const message = event.data;
                    if (message.command === 'selectedPathOutput') document.getElementById('outputDir').value = message.path;
                    if (message.command === 'selectedPathBackup') document.getElementById('backupDir').value = message.path;
                });

                renderTags('excludeContainer', excludes);
            </script>
        </body>
        </html>`;
    }

    public dispose() {
        SettingsPanel._panels.delete(this._rootPath);
        this._panel.dispose();
        while (this._disposables.length) {
            const x = this._disposables.pop();
            if (x) x.dispose();
        }
    }
}

async function detectThemeAtPath(folderPath: string) {
    const stylePath = path.join(folderPath, 'style.css');
    if (!await fs.pathExists(stylePath)) return null;
    const styleContent = await fs.readFile(stylePath, 'utf8');
    if (!/Theme Name:/i.test(styleContent) && !/Theme URI:/i.test(styleContent)) return null;
    const versionMatch = styleContent.match(/Version:\s*(.*)/i);
    const themeNameMatch = styleContent.match(/Theme Name:\s*(.*)/i);
    const version = versionMatch ? versionMatch[1].trim() : '0.0.1';
    const themeNameRaw = themeNameMatch ? themeNameMatch[1].trim() : path.basename(folderPath);
    return { rootPath: folderPath, themeName: sanitizeFileName(themeNameRaw), version };
}

async function getWordPressThemeFolders() {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) return [];

    const seen = new Set<string>();
    const results = [];

    for (const folder of workspaceFolders) {
        const rootPath = folder.uri.fsPath;

        const directTheme = await detectThemeAtPath(rootPath);
        if (directTheme && !seen.has(rootPath)) {
            seen.add(rootPath);
            results.push(directTheme);
            continue;
        }

        try {
            const entries = await fs.readdir(rootPath, { withFileTypes: true });
            for (const entry of entries) {
                if (!entry.isDirectory()) continue;
                const subPath = path.join(rootPath, entry.name);
                if (seen.has(subPath)) continue;
                const theme = await detectThemeAtPath(subPath);
                if (theme) {
                    seen.add(subPath);
                    results.push(theme);
                }
            }
        } catch {
            // ignore unreadable directories
        }
    }

    return results;
}

async function isWordPressThemeWorkspace(): Promise<boolean> {
    return (await getWordPressThemeFolders()).length > 0;
}

async function checkWorkspaceAndToggleStatusBar() {
    if (await isWordPressThemeWorkspace()) {
        myStatusBarItem.show();
    } else {
        myStatusBarItem.hide();
    }
}

async function getThemeInfo() {
    const themes = await getWordPressThemeFolders();

    if (themes.length === 0) {
        vscode.window.showErrorMessage('No WordPress theme found in the open workspace(s).');
        return null;
    }

    if (themes.length === 1) {
        return themes[0];
    }

    const pick = await vscode.window.showQuickPick(
        themes.map(t => ({
            label: t.themeName,
            description: `v${t.version}`,
            detail: t.rootPath,
            theme: t
        })),
        { placeHolder: 'Multiple themes found — select which one to work with' }
    );

    return pick ? pick.theme : null;
}

function sanitizeFileName(name: string): string {
    return name.replace(/[<>:"/\\|?*]/g, '_').trim();
}

async function getFinalOutputDir(info: { rootPath: string, themeName: string }) {
    const config = vscode.workspace.getConfiguration('wpThemePackager');
    const configDir = config.get<string>('outputDir');

    if (!configDir) {
        return path.resolve(info.rootPath, '..', 'version');
    }

    // If a global directory is set, create a subfolder for the theme
    return path.join(configDir, info.themeName);
}

async function packageTheme() {
    const info = await getThemeInfo();
    if (!info) return;

    const outputDir = await getFinalOutputDir(info);
    log(`Output directory: ${outputDir}`);

    if (!await fs.pathExists(outputDir)) {
        await fs.ensureDir(outputDir);
    }

    const config = vscode.workspace.getConfiguration('wpThemePackager');
    const globalExcludes = config.get<string[]>('excludeFiles') || [];
    const projectExcludes = await getProjectExcludes(info.rootPath);
    const excludeList = [...globalExcludes, ...projectExcludes];

    const zipName = `${info.themeName}-v${info.version}.zip`;
    const outputPath = path.join(outputDir, zipName);

    // Version Check
    if (await fs.pathExists(outputPath)) {
        const alwaysReplace = config.get<boolean>('alwaysReplace');
        if (!alwaysReplace) {
            const answer = await vscode.window.showWarningMessage(
                `Version ${info.version} already exists. Replace it?`,
                'Yes', 'No'
            );
            if (answer !== 'Yes') return;
        }
    }

    await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: "Packaging theme...",
        cancellable: false
    }, async (progress) => {
        const zip = new JSZip();
        // Pack all files wrapped in a folder with the theme's name 
        await processFolder(zip, info.rootPath, '', info.themeName, excludeList);

        const content = await zip.generateAsync({ type: 'nodebuffer' });
        await fs.writeFile(outputPath, content);
    });

    log(`Zip file created: ${outputPath}`);
    vscode.window.showInformationMessage(`Theme packaged: ${zipName}`);
    
    const uri = vscode.Uri.file(outputPath);
    log(`Revealing file: ${uri.fsPath}`);
    await vscode.commands.executeCommand('revealFileInOS', uri);

    if (config.get<boolean>('autoBackupAfterZip')) {
        log('Auto-backup triggered after zip.');
        await backupTheme(true);
    }
}

async function processFolder(zip: JSZip, rootPath: string, localRel: string, zipRel: string, excludeList: string[]) {
    const currentPath = path.join(rootPath, localRel);
    const files = await fs.readdir(currentPath);

    for (const file of files) {
        // Exclude root files if they match exclusions exactly or are included in Exclude List 
        if (excludeList.some(ex => file.toLowerCase() === ex.toLowerCase()) && localRel === '') {
            continue;
        }

        const fullPath = path.join(currentPath, file);
        const nextLocalRel = path.join(localRel, file);
        const nextZipRel = path.join(zipRel, file);
        
        // General exclusion checking by path segment
        if (excludeList.some(ex => nextLocalRel.includes(ex))) {
            continue;
        }

        const stat = await fs.stat(fullPath);

        if (stat.isDirectory()) {
            await processFolder(zip, rootPath, nextLocalRel, nextZipRel, excludeList);
        } else {
            const content = await fs.readFile(fullPath);
            zip.file(nextZipRel, content);
        }
    }
}

async function backupTheme(forceOverwrite: boolean = false) {
    const info = await getThemeInfo();
    if (!info) return;

    const config = vscode.workspace.getConfiguration('wpThemePackager');
    let backupDir = config.get<string>('backupDir');

    if (!backupDir) {
        const uri = await vscode.window.showOpenDialog({
            canSelectFolders: true,
            canSelectFiles: false,
            canSelectMany: false,
            openLabel: 'Select Backup Destination Folder (Global)'
        });

        if (!uri || uri.length === 0) return;
        backupDir = uri[0].fsPath;
        await config.update('backupDir', backupDir, vscode.ConfigurationTarget.Global);
        vscode.window.showInformationMessage(`Backup directory set to: ${backupDir}`);
    }

    const destPath = path.join(backupDir, info.themeName);
    const alwaysReplace = config.get<boolean>('alwaysReplace');

    if (await fs.pathExists(destPath)) {
        const files = await fs.readdir(destPath);
        if (files.length > 0 && !alwaysReplace && !forceOverwrite) {
            const answer = await vscode.window.showWarningMessage(
                `Destination folder already exists. Overwrite and sync?`,
                'Yes', 'No'
            );
            if (answer !== 'Yes') return;
        }
    }

    await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: "Backing up theme...",
        cancellable: false
    }, async (progress) => {
        const globalExcludes = config.get<string[]>('excludeFiles') || [];
        const projectExcludes = await getProjectExcludes(info.rootPath);
        const excludeList = [...globalExcludes, ...projectExcludes];

        try {
            await fs.copy(info.rootPath, destPath, {
                overwrite: true,
                preserveTimestamps: true,
                filter: (src, dest) => {
                    const relative = path.relative(info.rootPath, src);
                    if (!relative) return true; // root folder is fine
                    // Skip excluded files/folders by checking path segments
                    if (excludeList.some(ex => relative.includes(ex) || path.basename(src).toLowerCase() === ex.toLowerCase())) {
                        return false;
                    }
                    return true;
                }
            });
        } catch (err) {
            log(`Backup error: ${err}`);
            vscode.window.showErrorMessage(`Backup failed: ${err}`);
            throw err;
        }
    });

    log(`Backup completed for ${info.themeName} at ${destPath}`);
    vscode.window.showInformationMessage('Backup completed successfully.', 'Open Folder').then(selection => {
        if (selection === 'Open Folder') {
            const uri = vscode.Uri.file(destPath);
            log(`Opening backup folder: ${uri.fsPath}`);
            vscode.commands.executeCommand('revealFileInOS', uri);
        }
    });
}

async function openBackupFolder() {
    const info = await getThemeInfo();
    if (!info) return;

    const config = vscode.workspace.getConfiguration('wpThemePackager');
    const backupDir = config.get<string>('backupDir');

    if (!backupDir) {
        vscode.window.showErrorMessage('Backup directory is not configured.');
        return;
    }

    const destPath = path.join(backupDir, info.themeName);

    if (await fs.pathExists(destPath)) {
        const uri = vscode.Uri.file(destPath);
        log(`Revealing folder: ${uri.fsPath}`);
        await vscode.commands.executeCommand('revealFileInOS', uri);
    } else {
        vscode.window.showErrorMessage('Backup folder does not exist yet. Please run backup first.');
    }
}

async function openVersionsFolder() {
    const info = await getThemeInfo();
    if (!info) return;

    const outputDir = await getFinalOutputDir(info);

    if (await fs.pathExists(outputDir)) {
        const uri = vscode.Uri.file(outputDir);
        log(`Revealing versions folder: ${uri.fsPath}`);
        await vscode.commands.executeCommand('revealFileInOS', uri);
    } else {
        vscode.window.showErrorMessage('Versions folder does not exist yet.');
    }
}

async function getProjectExcludes(rootPath: string): Promise<string[]> {
    const filePath = path.join(rootPath, WPPACKAGER_FILE);
    if (!await fs.pathExists(filePath)) return [];
    const content = await fs.readFile(filePath, 'utf8');
    return content.split('\n').map(l => l.trim().replace(/^\/+|\/+$/g, '')).filter(l => l && !l.startsWith('#'));
}

async function saveProjectExcludes(rootPath: string, excludes: string[]): Promise<void> {
    const filePath = path.join(rootPath, WPPACKAGER_FILE);
    await fs.writeFile(filePath, excludes.join('\n'), 'utf8');
}

function getNonce() {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 32; i++) {
        text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
}

export function deactivate() {}
