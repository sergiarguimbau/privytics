import type { Framework } from '@openpanel/sdk-info';
import { ExternalLinkIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { FrameworkPicker, frameworksFor } from './framework-picker';
import {
  getInstallSnippets,
  type SnippetContext,
  scriptUrlOf,
  usesClientSecret,
} from './install-snippets';
import { installTarget, pastesScript, SITE_PLATFORMS } from './site-platforms';
import Syntax from '@/components/syntax';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { trackFunnel } from '@/utils/funnel-tracking';

type ProjectType = 'website' | 'app' | 'backend';

interface Props {
  projectId: string;
  projectTypes: ProjectType[];
  context: SnippetContext;
  /** What a personal link says the site is built with. */
  on?: string;
}

export function InstallManual({ projectId, projectTypes, context, on }: Props) {
  const [target] = useState(() => installTarget(on));
  const [framework, setFramework] = useState<Framework>(
    () => target.framework ?? frameworksFor(projectTypes).suggested[0]!
  );
  const [platform, setPlatform] = useState(target.platform);
  const frameworkLabelId = useId();
  const platformLabelId = useId();
  const snippets = getInstallSnippets(framework, context);
  const secretMissing = usesClientSecret(framework) && !context.clientSecret;
  const scriptUrl = scriptUrlOf(context);
  const loadsScript = snippets.some((snippet) =>
    snippet.code.includes(scriptUrl)
  );

  // Site builders have their own box for it, described above the snippet.
  const pastesElsewhere = pastesScript(framework) && platform.key !== 'code';

  const select = (next: Framework | null) => {
    if (!next) {
      return;
    }
    trackFunnel('onboarding_framework_selected', {
      projectId,
      framework: next.key,
    });
    setFramework(next);
  };

  const selectPlatform = (key: string) => {
    const next = SITE_PLATFORMS.find((candidate) => candidate.key === key);
    if (!next) {
      return;
    }
    trackFunnel('onboarding_site_platform_selected', {
      projectId,
      platform: next.key,
    });
    setPlatform(next);
  };

  return (
    <div className="col gap-6">
      <div className="row flex-wrap items-center gap-3">
        <span className="font-medium" id={frameworkLabelId}>
          Framework
        </span>
        <FrameworkPicker
          labelId={frameworkLabelId}
          onChange={select}
          projectTypes={projectTypes}
          value={framework}
        />
      </div>

      {pastesScript(framework) && (
        <div className="col gap-3 rounded-xl bg-def-200 p-4 dark:bg-def-300">
          <div className="row flex-wrap items-center gap-3">
            <span className="font-medium" id={platformLabelId}>
              Where do you paste it?
            </span>
            <Select onValueChange={selectPlatform} value={platform.key}>
              <SelectTrigger
                aria-labelledby={platformLabelId}
                className="w-full bg-background sm:w-56"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SITE_PLATFORMS.map((candidate) => (
                  <SelectItem key={candidate.key} value={candidate.key}>
                    {candidate.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p>{platform.steps}</p>
          {platform.note && (
            <p className="text-muted-foreground text-sm">{platform.note}</p>
          )}
          {platform.guide && (
            <a
              className="row items-center gap-1.5 self-start text-sm underline hover:text-foreground"
              href={platform.guide}
              onClick={() =>
                trackFunnel('onboarding_framework_guide_clicked', {
                  projectId,
                  framework: platform.key,
                })
              }
              rel="noreferrer"
              target="_blank"
            >
              Step by step for {platform.name}
              <ExternalLinkIcon size={14} />
            </a>
          )}
        </div>
      )}

      <div className="col gap-5">
        {snippets.map((snippet, index) => (
          <div className="col gap-2" key={snippet.title}>
            <div className="row items-center gap-2 font-medium">
              <span className="center-center size-5 rounded-full bg-def-200 text-xs tabular-nums dark:bg-def-300">
                {index + 1}
              </span>
              {pastesElsewhere ? 'Copy this code' : snippet.title}
            </div>
            <Syntax
              className="border"
              code={snippet.code}
              language={snippet.language}
              onCopy={() =>
                trackFunnel('onboarding_snippet_copied', {
                  projectId,
                  framework: framework.key,
                  step: index + 1,
                })
              }
              wrapLines={snippet.language === 'markdown'}
            />
          </div>
        ))}
        {snippets.length === 0 && (
          <p className="text-muted-foreground">
            {framework.name} is a community SDK. Its guide covers installation
            and usage.
          </p>
        )}
        {secretMissing && (
          <p className="rounded-lg bg-def-200 p-3 text-muted-foreground text-sm dark:bg-def-300">
            The client secret is only shown once, right after the client is
            created. Replace YOUR_CLIENT_SECRET with the one you saved, or
            create a new client under Settings → Clients.
          </p>
        )}
        <p className="text-muted-foreground text-sm">
          Privytics runs the open-source OpenPanel engine and uses its SDKs.
          Independent service, not affiliated with OpenPanel. Always set apiUrl
          to {context.apiUrl}
          {loadsScript && `, and load the script from ${scriptUrl}`}.
        </p>
        <a
          className="row items-center gap-1.5 self-start text-sm underline hover:text-foreground"
          href={framework.href}
          onClick={() =>
            trackFunnel('onboarding_framework_guide_clicked', {
              projectId,
              framework: framework.key,
            })
          }
          rel="noreferrer"
          target="_blank"
        >
          Full {framework.name} guide
          <ExternalLinkIcon size={14} />
        </a>
      </div>
    </div>
  );
}
