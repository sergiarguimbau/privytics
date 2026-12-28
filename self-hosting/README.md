# Self-hosting

Install Privytics on your server, or update it:

```bash
curl -fsSL https://github.com/sergiarguimbau/privytics/releases/latest/download/install.sh | sh
```

The [self-hosting guide](https://privytics.com/blog/self-host-privytics) explains
the rest: your own web server, email, backups and updates.

| File | What it is |
|---|---|
| `install.sh` | The installer. Writes `.env`, starts and updates everything |
| `docker-compose.yml` | The services it starts |

Everything else in this folder (`cli/`, `setup`, `update`,
`docker-compose.template.yml`, `coolify.yml` and the folders for each service)
comes from OpenPanel and installs **OpenPanel's** images. We keep it so that
merging their releases stays simple.
