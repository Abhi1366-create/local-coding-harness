/**
 * LocalForge Terminal Logo and Branding Banner
 */

export const LOCALFORGE_LOGO = `
 ██╗      ██████╗  ██████╗ █████╗ ██╗     ███████╗ ██████╗ ██████╗  ██████╗ ███████╗
 ██║     ██╔═══██╗██╔════╝██╔══██╗██║     ██╔════╝██╔═══██╗██╔══██╗██╔════╝ ██╔════╝
 ██║     ██║   ██║██║     ███████║██║     █████╗  ██║   ██║██████╔╝██║  ███╗█████╗  
 ██║     ██║   ██║██║     ██╔══██║██║     ██╔══╝  ██║   ██║██╔══██╗██║   ██║██╔══╝  
 ███████╗╚██████╔╝╚██████╗██║  ██║███████╗██║     ╚██████╔╝██║  ╚═╝╚██████╔╝███████╗
 ╚══════╝ ╚═════╝  ╚═════╝╚═╝  ╚═╝╚══════╝╚═╝      ╚═════╝ ╚═╝     ╚═════╝ ╚══════╝
                 ⚡ LOCAL AI CODING AGENT HARNESS (OLLAMA-ONLY) ⚡
`;

export interface BannerInfo {
  version?: string;
  ollamaStatus: 'online' | 'offline';
  ollamaUrl: string;
  installedModels: string[];
  selectedModel: string;
  projectDir: string;
}

export function formatBanner(info: BannerInfo): string {
  const border = '═'.repeat(84);
  const statusColor = info.ollamaStatus === 'online' ? '● ONLINE' : '○ OFFLINE';
  const modelList = info.installedModels.length > 0 
    ? info.installedModels.join(', ')
    : 'None detected';

  return `
${border}
${LOCALFORGE_LOGO.trim()}
${border}
  Version:       ${info.version || '0.2.2-localforge'}
  Ollama Engine: ${statusColor} (${info.ollamaUrl})
  Active Model:  ${info.selectedModel}
  Local Models:  ${modelList}
  Target Project:${info.projectDir}
${border}
`;
}
