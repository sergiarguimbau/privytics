// Legal + docs content (markdown), rendered by LegalPage via react-markdown.
// Drafts must be reviewed by qualified legal counsel before go-live.
import content from './content.json';

export const TERMS_MD: string = content.terms;
export const PRIVACY_MD: string = content.privacy;
export const DPA_MD: string = content.dpa;
export const COOKIE_MD: string = content.cookie;
export const ABOUT_MD: string = content.about;
export const DOCS_MD: string = content.docs;
export const METRICS_DOCS_MD: string = content.metrics;
// The assistant pages share everything after their own connect steps.
export const CLAUDE_DOCS_MD = `${content.claude}\n\n${content.mcp}`;
export const CHATGPT_DOCS_MD = `${content.chatgpt}\n\n${content.mcp}`;
export const CURSOR_DOCS_MD = `${content.cursor}\n\n${content.mcp}`;
export const MCP_CLIENTS_DOCS_MD = `${content.mcpClients}\n\n${content.mcp}`;
