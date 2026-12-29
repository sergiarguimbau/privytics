import { zodResolver } from '@hookform/resolvers/zod';
import {
  defaultAllowedOrigins,
  LOCAL_DEV_ORIGIN,
  zOnboardingProject,
} from '@openpanel/core/modules/onboarding/onboarding.constants';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import {
  BuildingIcon,
  CheckIcon,
  type LucideIcon,
  MonitorIcon,
  ServerIcon,
  SmartphoneIcon,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import {
  Controller,
  type SubmitErrorHandler,
  type SubmitHandler,
  useForm,
  useWatch,
} from 'react-hook-form';
import { z } from 'zod';
import AnimateHeight from '@/components/animate-height';
import {
  fieldMessageId,
  InputWithLabel,
  WithLabel,
} from '@/components/forms/input-with-label';
import TagInput from '@/components/forms/tag-input';
import FullPageLoadingState from '@/components/full-page-loading-state';
import { OnboardingHeading } from '@/components/onboarding/onboarding-heading';
import { SerieIcon } from '@/components/report-chart/common/serie-icon';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Label } from '@/components/ui/label';
import { rememberOnboardingKeys } from '@/hooks/use-client-secret';
import { handleError, useTRPC } from '@/integrations/trpc/react';
import { toOrigin } from '@/utils/origin';
import { cn } from '@/utils/cn';
import {
  failureReason,
  trackFunnel,
  useSecondsOnStep,
} from '@/utils/funnel-tracking';
import { zPersonalLink } from '@/utils/personal-link';
import { isSignedIn } from '@/utils/route-session';

const validateSearch = zPersonalLink.extend({
  inviteId: z.string().optional(),
  // Set by the OAuth sign-up redirect (sign-in-oauth.tsx).
  signup: z.enum(['google', 'github']).optional().catch(undefined),
});
export const Route = createFileRoute('/_steps/onboarding/project')({
  component: Component,
  validateSearch,
  beforeLoad: async ({ context, search }) => {
    if (!(await isSignedIn(context))) {
      throw redirect({
        to: '/onboarding',
        search: { site: search.site, on: search.on },
      });
    }
  },
  loader: async ({ context, location }) => {
    const search = validateSearch.safeParse(location.search);
    const promises: Promise<unknown>[] = [
      context.queryClient.prefetchQuery(
        context.trpc.organization.list.queryOptions()
      ),
    ];
    if (search.success && search.data.inviteId) {
      promises.push(
        context.queryClient.prefetchQuery(
          context.trpc.organization.getInvite.queryOptions({
            inviteId: search.data.inviteId,
          })
        )
      );
    }
    await Promise.all(promises);
  },
  pendingComponent: FullPageLoadingState,
});

type IForm = z.infer<typeof zOnboardingProject>;
type ProjectType = 'website' | 'app' | 'backend';

const PROJECT_TYPES: {
  key: ProjectType;
  label: string;
  description: string;
  Icon: LucideIcon;
}[] = [
  {
    key: 'website',
    label: 'Website',
    description: 'Pages, traffic sources, funnels',
    Icon: MonitorIcon,
  },
  {
    key: 'app',
    label: 'App',
    description: 'iOS, Android, React Native',
    Icon: SmartphoneIcon,
  },
  {
    key: 'backend',
    label: 'Backend / API',
    description: 'Server-side events',
    Icon: ServerIcon,
  },
];

// Counts the workspaces that came from the links we write to people.
const PERSONAL_LINK_ATTRIBUTION = {
  utmSource: 'email',
  utmCampaign: 'personal-link',
};

const TIMEZONES = ['UTC', ...Intl.supportedValuesOf('timeZone')].map(
  (zone) => ({ value: zone, label: zone })
);

function Component() {
  const workspaceFieldId = useId();
  const { signup, site, on } = Route.useSearch();
  const siteOrigin = site ? toOrigin(site) : '';
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: organizations } = useQuery(
    trpc.organization.list.queryOptions(undefined, { initialData: [] })
  );
  // Only a user's first workspace carries the free allowance, so warn before
  // they create a second one rather than letting them install a snippet and
  // discover it as a silent rejection. The limit is enforced server-side
  // regardless.
  const { data: hasFreeOrganization } = useQuery(
    trpc.organization.hasFreeOrganization.queryOptions(undefined, {
      initialData: false,
    })
  );
  const navigate = useNavigate();
  const secondsOnStep = useSecondsOnStep();
  const mutation = useMutation(
    trpc.onboarding.project.mutationOptions({
      onError(error) {
        trackFunnel('onboarding_project_create_failed', {
          reason: failureReason(error),
        });
        handleError(error);
      },
      onSuccess(res, input) {
        trackFunnel('onboarding_project_created', {
          projectId: res.projectId,
          types: [
            input.website && 'website',
            input.app && 'app',
            input.backend && 'backend',
          ].filter((type): type is string => Boolean(type)),
          hasDomain: Boolean(input.domain),
          extraDomains: Math.max(
            0,
            (input.cors ?? []).filter((origin) => origin !== LOCAL_DEV_ORIGIN)
              .length - 1
          ),
          createdWorkspace: Boolean(input.organization),
          secondsOnStep: secondsOnStep(),
        });
        queryClient.invalidateQueries(trpc.organization.list.queryFilter());
        // Keep the keys either way: they are only ever returned once, and they
        // are remembered so the connect step still works if the user comes
        // back to it after picking a plan.
        if (res.projectId) {
          rememberOnboardingKeys(res.projectId, {
            clientSecret: res.secret,
            mcpToken: res.mcpToken,
          });
        }
        // A workspace with no allowance rejects every event, so sending the
        // user to install the snippet first is a dead end. Billing first.
        if (res.requiresPlan) {
          navigate({
            to: '/$organizationId/billing',
            params: {
              organizationId: res.organizationId,
            },
          });
          return;
        }
        navigate({
          to: '/onboarding/$projectId/connect',
          params: {
            projectId: res.projectId!,
          },
          search: { site, on },
        });
      },
    })
  );

  const form = useForm<IForm>({
    resolver: zodResolver(zOnboardingProject),
    defaultValues: {
      organization: '',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      project: site ?? '',
      domain: siteOrigin,
      cors: siteOrigin ? defaultAllowedOrigins(siteOrigin) : [],
      website: Boolean(site),
      app: false,
      backend: false,
    },
  });

  const [isWebsite, isApp, isBackend, projectName, domain, workspaceName] =
    useWatch({
      control: form.control,
      name: ['website', 'app', 'backend', 'project', 'domain', 'organization'],
    });
  const selectedTypes: Record<ProjectType, boolean> = {
    website: isWebsite,
    app: isApp,
    backend: isBackend,
  };

  const hasWorkspaces = organizations.length > 0;
  const [useExistingWorkspace, setUseExistingWorkspace] = useState(true);
  const createsWorkspace = !(hasWorkspaces && useExistingWorkspace);
  const [workspaceEdited, setWorkspaceEdited] = useState(false);
  const [showWorkspaceSettings, setShowWorkspaceSettings] = useState(false);
  const [showCorsInput, setShowCorsInput] = useState(false);
  const completedWebsite = useRef<string | null>(siteOrigin || null);
  // A personal link already answers every question of the form.
  const [showForm, setShowForm] = useState(!site);

  useEffect(() => {
    trackFunnel('onboarding_project_viewed', { hasWorkspaces });
  }, [hasWorkspaces]);

  useEffect(() => {
    if (!signup) {
      return;
    }
    trackFunnel('auth_signup_succeeded', { provider: signup, hasInvite: false });
    // Drop the tag so a reload does not count the sign-up twice.
    navigate({
      to: '/onboarding/project',
      search: (prev) => ({ ...prev, signup: undefined }),
      replace: true,
    });
  }, [signup, navigate]);

  // The workspace is the billing unit, not something a new user should have
  // to name before seeing a single chart: it follows the project name until
  // they edit it themselves.
  useEffect(() => {
    if (!workspaceEdited) {
      form.setValue('organization', projectName);
    }
  }, [projectName, workspaceEdited, form]);

  useEffect(() => {
    if (!isWebsite) {
      form.setValue('domain', null);
      form.setValue('cors', []);
      completedWebsite.current = null;
      setShowCorsInput(false);
    }
  }, [isWebsite, form]);

  useEffect(() => {
    form.clearErrors();
  }, [isWebsite, isApp, isBackend, form]);

  const completeWebsite = () => {
    const value = toOrigin(form.getValues('domain') ?? '');
    if (!value) {
      return;
    }
    form.setValue('domain', value, { shouldValidate: true });
    // The origins added for the website follow the website; the
    // ones the user added by hand stay.
    if (value === completedWebsite.current) {
      return;
    }
    const previous = completedWebsite.current
      ? defaultAllowedOrigins(completedWebsite.current)
      : [];
    completedWebsite.current = value;
    form.setValue('cors', [
      ...new Set([
        ...defaultAllowedOrigins(value),
        ...form.getValues().cors.filter((origin) => !previous.includes(origin)),
      ]),
    ]);
  };

  // `enforceAccess` checks any organizationId key that is present, even an
  // undefined one, so each branch sends only its own workspace field.
  const onSubmit: SubmitHandler<IForm> = ({
    organization,
    organizationId,
    ...values
  }) => {
    if (createsWorkspace) {
      mutation.mutate({
        ...values,
        organization,
        attribution: site ? PERSONAL_LINK_ATTRIBUTION : undefined,
      });
      return;
    }
    if (!organizationId) {
      form.setError('organizationId', { message: 'Select a workspace' });
      return;
    }
    mutation.mutate({ ...values, organizationId });
  };
  const onInvalid: SubmitErrorHandler<IForm> = (errors) => {
    trackFunnel('onboarding_project_invalid', {
      fields: Object.keys(errors),
    });
    // The field that needs attention may be behind the summary.
    setShowForm(true);
  };

  const typeError =
    form.formState.errors.website?.message ??
    form.formState.errors.app?.message ??
    form.formState.errors.backend?.message;

  const submit = (event: React.FormEvent) => {
    // Enter submits while the field still has focus, so no blur ran.
    completeWebsite();
    return form.handleSubmit(onSubmit, onInvalid)(event);
  };

  // Someone with a workspace still has to say which one the project goes in.
  if (site && !(showForm || hasWorkspaces)) {
    return (
      <form className="col gap-8" onSubmit={submit}>
        <OnboardingHeading
          description="Your link already answered the questions. Check it is the right website and create the project."
          title={`Set up ${site}`}
        />
        <div className="row items-center gap-4 rounded-xl border p-5">
          <SerieIcon className="size-8 shrink-0" name={siteOrigin} />
          <div className="col min-w-0 flex-1 gap-0.5">
            <div className="truncate font-medium">{projectName}</div>
            <div className="truncate text-muted-foreground text-sm">
              Website · Free plan, 10,000 events a month
            </div>
          </div>
          <button
            className="shrink-0 text-sm underline-offset-4 hover:underline"
            onClick={() => setShowForm(true)}
            type="button"
          >
            Change
          </button>
        </div>
        <Button
          className="w-full"
          loading={mutation.isPending}
          size="xl"
          type="submit"
        >
          Create project
        </Button>
      </form>
    );
  }

  return (
    <form className="col" onSubmit={submit}>
      <OnboardingHeading
        className="mb-10"
        description="A project is one website, app or service you want to track. You can add more later."
        title={hasWorkspaces ? 'Create a project' : 'Create your first project'}
      />

      {hasWorkspaces && (
        <div className="col mb-10 gap-3">
          <Label className="mb-0 text-base">Workspace</Label>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-def-200 p-1 dark:bg-def-300">
            {[
              { label: 'Use existing workspace', existing: true },
              { label: 'Create new workspace', existing: false },
            ].map((option) => (
              <button
                aria-pressed={useExistingWorkspace === option.existing}
                className={cn(
                  'rounded-lg px-4 py-2.5 font-medium transition-colors',
                  useExistingWorkspace === option.existing
                    ? 'bg-background shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                key={option.label}
                onClick={() => {
                  trackFunnel('onboarding_workspace_mode_changed', {
                    mode: option.existing ? 'existing' : 'new',
                  });
                  setUseExistingWorkspace(option.existing);
                }}
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>
          <AnimateHeight open={!createsWorkspace}>
            <Controller
              control={form.control}
              name="organizationId"
              render={({ field, formState }) => (
                <WithLabel
                  error={formState.errors.organizationId?.message}
                  id={workspaceFieldId}
                  label="Which workspace?"
                >
                  <Combobox
                    aria-describedby={
                      formState.errors.organizationId
                        ? fieldMessageId(workspaceFieldId)
                        : undefined
                    }
                    className="w-full"
                    error={formState.errors.organizationId?.message}
                    icon={BuildingIcon}
                    id={workspaceFieldId}
                    items={organizations.map((item) => ({
                      label: item.name,
                      value: item.id,
                    }))}
                    onChange={field.onChange}
                    placeholder="Select workspace"
                    size="xl"
                    value={field.value}
                    variant="input"
                  />
                </WithLabel>
              )}
            />
          </AnimateHeight>
          <AnimateHeight open={createsWorkspace && hasFreeOrganization}>
            <div className="rounded-xl border bg-def-100 p-4 text-sm">
              <div className="font-medium">
                This workspace will not collect events until you pick a plan
              </div>
              <p className="mt-1 text-muted-foreground leading-normal">
                The free 10,000 events a month applies to your first workspace
                only. You can create this one now, but it starts with no event
                allowance and will reject incoming events until you choose a
                plan on its billing page. Workspaces you are invited to are not
                affected.
              </p>
            </div>
          </AnimateHeight>
        </div>
      )}

      <InputWithLabel
        autoFocus
        className="mb-10"
        error={form.formState.errors.project?.message}
        label="Project name"
        placeholder="Acme"
        size="xl"
        {...form.register('project')}
      />

      <div className="col mb-10 gap-3">
        <Label className="mb-0 text-base">What are you tracking?</Label>
        <div className="grid gap-3 sm:grid-cols-3">
          {PROJECT_TYPES.map(({ key, label, description, Icon }) => {
            const active = selectedTypes[key];
            return (
              <button
                aria-pressed={active}
                className={cn(
                  'col relative items-start gap-3 rounded-xl p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-foreground text-background'
                    : 'bg-def-200 hover:bg-def-300 dark:bg-def-300 dark:hover:bg-def-400/60'
                )}
                key={key}
                onClick={() => {
                  trackFunnel('onboarding_project_type_toggled', {
                    type: key,
                    selected: !active,
                  });
                  form.setValue(key, !active, { shouldValidate: true });
                }}
                type="button"
              >
                <Icon size={22} strokeWidth={1.75} />
                <span className="col gap-0.5">
                  <span className="font-medium">{label}</span>
                  <span
                    className={cn(
                      'text-xs',
                      active ? 'text-background/70' : 'text-muted-foreground'
                    )}
                  >
                    {description}
                  </span>
                </span>
                {active && (
                  <CheckIcon className="absolute top-4 right-4" size={16} />
                )}
              </button>
            );
          })}
        </div>
        <p className="text-muted-foreground text-sm">
          Pick everything that applies. It only decides which install guides we
          show first.
        </p>
        {typeError && (
          <p className="text-destructive text-sm">
            Pick at least one thing to track
          </p>
        )}
      </div>

      <AnimateHeight open={isWebsite}>
        <div className="col gap-3 pb-10">
          <InputWithLabel
            error={form.formState.errors.domain?.message}
            hint="Not online yet? Enter localhost. Browser events are accepted from this domain and from your own computer, so you can test before you publish."
            inputMode="url"
            label="Website URL"
            placeholder="acme.com"
            size="xl"
            {...form.register('domain')}
            onBlur={completeWebsite}
          />
          {domain && (
            <button
              className="self-start text-muted-foreground text-sm hover:text-foreground hover:underline"
              onClick={() => {
                trackFunnel('onboarding_extra_domains_toggled', {
                  open: !showCorsInput,
                });
                setShowCorsInput((open) => !open);
              }}
              type="button"
            >
              Also track other domains (staging, previews…)
            </button>
          )}
          <AnimateHeight open={showCorsInput}>
            <Controller
              control={form.control}
              name="cors"
              render={({ field }) => (
                <WithLabel
                  error={form.formState.errors.cors?.message}
                  label="Allowed domains"
                >
                  <TagInput
                    {...field}
                    error={form.formState.errors.cors?.message}
                    onChange={(values: string[]) =>
                      field.onChange(values.map(toOrigin))
                    }
                    placeholder="Add a domain and press Enter"
                    renderTag={(tag: string) =>
                      tag === '*' ? 'Any domain' : tag
                    }
                    value={field.value ?? []}
                  />
                </WithLabel>
              )}
            />
          </AnimateHeight>
        </div>
      </AnimateHeight>

      <AnimateHeight open={createsWorkspace}>
        <div className="col mb-10 gap-3 rounded-xl border p-5">
          <div className="row items-center justify-between gap-4">
            <div className="text-muted-foreground text-sm">
              Workspace{' '}
              <span className="font-medium text-foreground">
                {workspaceName || 'named after the project'}
              </span>{' '}
              · {form.getValues('timezone')}
            </div>
            <button
              className="shrink-0 text-sm underline-offset-4 hover:underline"
              onClick={() => {
                trackFunnel('onboarding_workspace_settings_toggled', {
                  open: !showWorkspaceSettings,
                });
                setShowWorkspaceSettings((open) => !open);
              }}
              type="button"
            >
              {showWorkspaceSettings ? 'Done' : 'Change'}
            </button>
          </div>
          <AnimateHeight open={showWorkspaceSettings}>
            <div className="grid gap-4 pt-3 sm:grid-cols-2">
              <InputWithLabel
                error={form.formState.errors.organization?.message}
                hint="Your team and billing live here."
                label="Workspace name"
                placeholder="Acme Inc"
                size="xl"
                {...form.register('organization', {
                  onChange: () => setWorkspaceEdited(true),
                })}
              />
              <Controller
                control={form.control}
                name="timezone"
                render={({ field }) => (
                  <WithLabel
                    hint="Used for daily and weekly reports."
                    label="Timezone"
                  >
                    <Combobox
                      className="w-full"
                      items={TIMEZONES}
                      onChange={field.onChange}
                      placeholder="Select timezone"
                      searchable
                      size="xl"
                      value={field.value}
                    />
                  </WithLabel>
                )}
              />
            </div>
          </AnimateHeight>
        </div>
      </AnimateHeight>

      <div className="row justify-end border-t pt-8">
        <Button
          className="min-w-44"
          loading={mutation.isPending}
          size="xl"
          type="submit"
        >
          Create project
        </Button>
      </div>
    </form>
  );
}
