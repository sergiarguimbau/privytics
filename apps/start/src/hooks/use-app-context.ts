import { selfHostedScriptUrl } from '@openpanel/shared/install-snippets';
import { useRouteContext } from '@tanstack/react-router';

export function useAppContext() {
  const params = useRouteContext({
    strict: false,
  });

  if (
    !(params.apiUrl && params.dashboardUrl) ||
    typeof params.isSelfHosted === 'undefined'
  ) {
    throw new Error('API URL or dashboard URL is not set');
  }

  return {
    apiUrl: params.apiUrl,
    dashboardUrl: params.dashboardUrl,
    isSelfHosted: params.isSelfHosted,
    /** Where install snippets load op1.js from; undefined means the hosted copy. */
    scriptUrl: params.isSelfHosted
      ? selfHostedScriptUrl(params.dashboardUrl)
      : undefined,
    isMaintenance: params.isMaintenance ?? false,
    isDemo: params.isDemo ?? false,
  };
}
