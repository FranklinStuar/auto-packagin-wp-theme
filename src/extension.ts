import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs-extra';
import JSZip = require('jszip');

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
        case 'config':
            SettingsPanel.createOrShow(context.extensionUri);
            break;
        case 'open_backup_dir':
            await openBackupFolder();
            break;
        case 'open_versions_dir':
            await openVersionsFolder();
            break;
    }
}

class SettingsPanel {
    public static currentPanel: SettingsPanel | undefined;
    private readonly _panel: vscode.WebviewPanel;
    private _disposables: vscode.Disposable[] = [];

    private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri) {
        this._panel = panel;
        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
        this._panel.webview.html = this._getHtmlForWebview(this._panel.webview);
        this._setWebviewMessageListener(this._panel.webview);
    }

    public static createOrShow(extensionUri: vscode.Uri) {
        if (SettingsPanel.currentPanel) {
            SettingsPanel.currentPanel._panel.reveal(vscode.ViewColumn.One);
            return;
        }

        const panel = vscode.window.createWebviewPanel(
            'wpPackagerSettings',
            'WP Packager Configuration',
            vscode.ViewColumn.One,
            { enableScripts: true }
        );

        SettingsPanel.currentPanel = new SettingsPanel(panel, extensionUri);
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
                    await config.update('projectExcludeFiles', message.settings.projectExcludeFiles, vscode.ConfigurationTarget.Workspace);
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
            }
        }, null, this._disposables);
    }

    private _getHtmlForWebview(webview: vscode.Webview) {
        const config = vscode.workspace.getConfiguration('wpThemePackager');
        const outputDir = config.get<string>('outputDir') || '';
        const alwaysReplace = config.get<boolean>('alwaysReplace') || false;
        const autoBackupAfterZip = config.get<boolean>('autoBackupAfterZip') || false;
        const backupDir = config.get<string>('backupDir') || '';
        const excludeFiles = config.get<string[]>('excludeFiles') || [];
        const projectExcludeFiles = config.get<string[]>('projectExcludeFiles') || [];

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
            <h1>WordPress Theme Packager Settings</h1>
            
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
                <div id="projectExcludeContainer" class="tag-input"></div>
                <div style="margin-top: 10px; display: flex; gap: 5px;">
                    <input type="text" id="newProjectExclude" placeholder="Add file/folder to ignore carefully..." style="flex: 1;">
                    <button id="addProjectExcludeBtn">Add Project</button>
                </div>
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
                let projectExcludes = ${JSON.stringify(projectExcludeFiles)};

                function renderTags(containerId, arr, isProject) {
                    const container = document.getElementById(containerId);
                    container.innerHTML = '';
                    arr.forEach((ex, index) => {
                        const tag = document.createElement('div');
                        tag.className = 'tag' + (isProject ? ' project-tag' : '');
                        const text = document.createTextNode(ex + ' ');
                        tag.appendChild(text);
                        const removeBtn = document.createElement('span');
                        removeBtn.textContent = '×';
                        removeBtn.addEventListener('click', () => {
                            arr.splice(index, 1);
                            renderTags(containerId, arr, isProject);
                        });
                        tag.appendChild(removeBtn);
                        container.appendChild(tag);
                    });
                }

                document.getElementById('addExcludeBtn').addEventListener('click', () => {
                    const input = document.getElementById('newExclude');
                    if (input.value.trim()) { excludes.push(input.value.trim()); input.value = ''; renderTags('excludeContainer', excludes, false); }
                });

                document.getElementById('addProjectExcludeBtn').addEventListener('click', () => {
                    const input = document.getElementById('newProjectExclude');
                    if (input.value.trim()) { projectExcludes.push(input.value.trim()); input.value = ''; renderTags('projectExcludeContainer', projectExcludes, true); }
                });

                document.getElementById('browseBtnOutput').addEventListener('click', () => vscode.postMessage({ command: 'browseOutput' }));
                document.getElementById('browseBtnBackup').addEventListener('click', () => vscode.postMessage({ command: 'browseBackup' }));
                document.getElementById('changeShortcutBtn').addEventListener('click', () => vscode.postMessage({ command: 'openKeybindings' }));

                document.getElementById('saveBtn').addEventListener('click', () => {
                    vscode.postMessage({
                        command: 'save',
                        settings: {
                            outputDir: document.getElementById('outputDir').value,
                            alwaysReplace: document.getElementById('alwaysReplace').checked,
                            autoBackupAfterZip: document.getElementById('autoBackupAfterZip').checked,
                            backupDir: document.getElementById('backupDir').value,
                            excludeFiles: excludes,
                            projectExcludeFiles: projectExcludes
                        }
                    });
                });

                window.addEventListener('message', event => {
                    const message = event.data;
                    if (message.command === 'selectedPathOutput') document.getElementById('outputDir').value = message.path;
                    if (message.command === 'selectedPathBackup') document.getElementById('backupDir').value = message.path;
                });

                renderTags('excludeContainer', excludes, false);
                renderTags('projectExcludeContainer', projectExcludes, true);
            </script>
        </body>
        </html>`;
    }

    public dispose() {
        SettingsPanel.currentPanel = undefined;
        this._panel.dispose();
        while (this._disposables.length) {
            const x = this._disposables.pop();
            if (x) {
                x.dispose();
            }
        }
    }
}

async function isWordPressThemeWorkspace(): Promise<boolean> {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
        return false;
    }

    for (const folder of workspaceFolders) {
        const rootPath = folder.uri.fsPath;
        const stylePath = path.join(rootPath, 'style.css');
        if (await fs.pathExists(stylePath)) {
            const styleContent = await fs.readFile(stylePath, 'utf8');
            if (/Theme Name:/i.test(styleContent) || /Theme URI:/i.test(styleContent)) {
                return true;
            }
        }
    }
    return false;
}

async function checkWorkspaceAndToggleStatusBar() {
    if (await isWordPressThemeWorkspace()) {
        myStatusBarItem.show();
    } else {
        myStatusBarItem.hide();
    }
}

async function getThemeInfo() {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders) {
        vscode.window.showErrorMessage('No workspace folder open.');
        return null;
    }

    const rootPath = workspaceFolders[0].uri.fsPath;
    const stylePath = path.join(rootPath, 'style.css');
    
    if (!await fs.pathExists(stylePath)) {
        vscode.window.showErrorMessage('style.css not found. Is this a WordPress theme folder?');
        return null;
    }

    const styleContent = await fs.readFile(stylePath, 'utf8');
    const versionMatch = styleContent.match(/Version:\s*(.*)/i);

    const version = versionMatch ? versionMatch[1].trim() : '0.0.1';
    
    const themeNameRaw = path.basename(rootPath);
    const themeName = sanitizeFileName(themeNameRaw);

    return { rootPath, themeName, version };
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
    const projectExcludes = config.get<string[]>('projectExcludeFiles') || [];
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
        const projectExcludes = config.get<string[]>('projectExcludeFiles') || [];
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

function getNonce() {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 32; i++) {
        text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
}

export function deactivate() {}
