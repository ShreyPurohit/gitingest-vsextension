/** Colours follow the editor's theme through the class VS Code puts on `body`. */
const COLORS = `
body {
    --page: #fffdf8;
    --card: #fafafa;
    --panel: #fff4da;
    --ink: #1a1a1a;
    --line: #1a1a1a;
    --hover: rgba(26, 26, 26, 0.08);
    --accent: #ffc480;
    --on-accent: #1a1a1a;
    --danger: #e74c3c;
    --on-danger: #ffffff;
    --success: #27ae60;
    --info: #3498db;
    --warning: #f39c12;
    color-scheme: light;
}
body.vscode-dark,
body.vscode-high-contrast:not(.vscode-high-contrast-light) {
    --page: #1b1916;
    --card: #23201c;
    --panel: #2d2821;
    --ink: #f3ecdf;
    --line: #7d725f;
    --hover: rgba(243, 236, 223, 0.12);
    --danger: #ff8a7a;
    --on-danger: #1a1a1a;
    --success: #6fdc9b;
    --info: #7cc0f5;
    --warning: #f7b955;
    color-scheme: dark;
}
`;

export const STYLES = `${COLORS}
body {
    font-family:
        -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
    padding: 20px;
    color: var(--ink);
    line-height: 1.6;
    background-color: var(--page);
}
.shadow-wrapper {
    position: relative;
}
.shadow-wrapper::before {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--line);
    border-radius: 12px;
    transform: translate(2px, 2px);
    z-index: 10;
}
.content-wrapper {
    background: var(--card);
    border: 3px solid var(--line);
    border-radius: 12px;
    padding: 24px;
    position: relative;
    z-index: 20;
}
.loading-container {
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 400px;
}
.loading-content {
    width: 100%;
    max-width: 500px;
    text-align: center;
}
.loader-wrapper {
    margin-bottom: 2rem;
}
.loading-title {
    font-size: 1.5rem;
    font-weight: 600;
    margin: 1rem 0;
    color: var(--ink);
}
.loader {
    border: 4px solid var(--panel);
    border-top: 4px solid var(--accent);
    border-radius: 50%;
    width: 60px;
    height: 60px;
    animation: spin 1s linear infinite;
    margin: 0 auto;
}
.status-container {
    margin: 2rem 0;
}
.status-item {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
    padding: 0.75rem;
    margin-bottom: 0.75rem;
    border-radius: 8px;
    background: var(--panel);
    border: 2px solid var(--line);
    font-size: 1rem;
    transition: transform 0.2s ease;
}
.status-item:hover {
    transform: translateY(-1px);
}
.status-item.success {
    color: var(--success);
}
.status-item.error {
    color: var(--danger);
}
.status-item.warning {
    color: var(--warning);
}
.status-item.info {
    color: var(--info);
}
.status-icon {
    display: flex;
    align-items: center;
}
.status-text {
    font-weight: 500;
}
@keyframes spin {
    0% {
        transform: rotate(0deg);
    }
    100% {
        transform: rotate(360deg);
    }
}
.inner-content {
    background: var(--panel);
    border: 3px solid var(--line);
    border-radius: 12px;
    padding: 24px;
    position: relative;
}
.grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 24px;
    margin-bottom: 24px;
}
@media (max-width: 768px) {
    .grid {
        grid-template-columns: 1fr;
    }
}
.section-title {
    font-size: 1.25rem;
    font-weight: bold;
    color: var(--ink);
    margin-bottom: 16px;
}
.section-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 16px;
}
button {
    padding: 12px 24px;
    cursor: pointer;
    border-radius: 8px;
    font-weight: 600;
    font-size: 1rem;
    transition: all 0.2s;
    position: relative;
    z-index: 20;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
}
.primary-button {
    background-color: var(--accent);
    color: var(--on-accent);
    border: 3px solid var(--line);
}
.primary-button:hover {
    transform: translate(-1px, -1px);
}
.primary-button:disabled,
.danger-button:disabled {
    opacity: 0.55;
    cursor: not-allowed;
    transform: none;
}
.danger-button {
    background-color: var(--danger);
    color: var(--on-danger);
    border: 3px solid var(--line);
}
.danger-button:hover {
    transform: translate(-1px, -1px);
}
.button-group {
    display: flex;
    gap: 12px;
    margin-top: 16px;
}
.section-shadow-wrapper {
    position: relative;
    margin-bottom: 16px;
}
.section-shadow-wrapper::before {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--line);
    border-radius: 8px;
    transform: translate(2px, 2px);
    z-index: 10;
}
.content-box {
    background: var(--panel);
    border: 3px solid var(--line);
    border-radius: 8px;
    padding: 16px;
    position: relative;
    z-index: 20;
    display: flex;
    flex-direction: column;
    height: 100%;
}
textarea,
input[type='number'],
pre {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.875rem;
    line-height: 1.5;
    padding: 12px;
    background: var(--panel);
    border: 3px solid var(--line);
    border-radius: 4px;
    width: 100%;
    min-height: 150px;
    resize: vertical;
    white-space: pre-wrap;
    word-wrap: break-word;
    margin: 0;
}
.scrollable-content {
    position: relative;
    max-height: 300px;
    overflow-y: auto;
    overflow-x: hidden;
    border: 3px solid var(--line);
    border-radius: 4px;
    background: var(--panel);
}
.scrollable-content pre {
    border: none;
    margin: 0;
    height: 100%;
}
.error-container {
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 400px;
}
.error-content {
    width: 100%;
    max-width: 500px;
    text-align: center;
}
.error-icon {
    color: var(--danger);
    margin-bottom: 1.5rem;
}
.error-title {
    font-size: 1.75rem;
    font-weight: 600;
    color: var(--danger);
    margin-bottom: 1.5rem;
}
.error-messages {
    margin: 2rem 0;
}
.error-message {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
    padding: 0.75rem;
    margin-bottom: 0.75rem;
    border-radius: 8px;
    background: var(--panel);
    border: 2px solid var(--line);
    font-size: 1rem;
    transition: transform 0.2s ease;
}
.error-message:hover {
    transform: translateY(-1px);
}
.error-message-icon {
    display: flex;
    align-items: center;
    color: var(--danger);
}
.error-message-text {
    font-weight: 500;
    color: var(--ink);
}
.error-actions {
    display: flex;
    gap: 1rem;
    justify-content: center;
    margin-top: 2rem;
}
.filter-row {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 16px;
}
.filter-row:last-child {
    margin-bottom: 0;
}
.filter-row select,
.filter-row input[type='text'] {
    box-sizing: border-box;
    height: 44px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.875rem;
    padding: 8px 12px;
    background: var(--panel);
    border: 3px solid var(--line);
    border-radius: 4px;
    color: var(--ink);
}
.filter-row select {
    width: auto;
    font-weight: 600;
}
.filter-row input[type='text'] {
    flex: 1;
    min-width: 200px;
}
.filter-row-size {
    gap: 16px;
}
.filter-row-size label {
    font-weight: 500;
}
.filter-row input[type='range'] {
    flex: 1;
    min-width: 160px;
    max-width: 320px;
    accent-color: var(--accent);
}
.tree {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.875rem;
    line-height: 1.5;
    padding: 12px;
}
.tree-line {
    padding: 1px 4px;
    white-space: pre;
    border-radius: 4px;
}
.tree-entry {
    cursor: pointer;
}
.tree-entry:hover {
    background: var(--hover);
}
.tree-entry:focus-visible {
    outline: 2px solid var(--line);
    outline-offset: -2px;
}
.tree-entry.is-excluded {
    text-decoration: line-through;
    opacity: 0.55;
}
.tree-entry.is-included {
    font-weight: 700;
}
`;
