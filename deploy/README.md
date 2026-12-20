# Nasazení

## A) Domácí / firemní server za routerem (doporučeno pro NEXO)

Na serveru jeden příkaz — nainstaluje nginx, stáhne web, spustí ho na portu 8080 a každé 2 minuty si stáhne novou verzi z GitHubu:

```bash
curl -fsSL https://raw.githubusercontent.com/cermakji-dev/seznamkanexo/main/deploy/setup-home-server.sh | sudo bash
```

Na internet pak přes Cloudflare Tunnel (bez otevírání portů, HTTPS automaticky).

### Vlastní Supabase na stejném serveru

```bash
curl -fsSL https://raw.githubusercontent.com/cermakji-dev/seznamkanexo/main/deploy/setup-supabase.sh | sudo EXPORT_TOKEN=xxx bash
```

Nainstaluje Docker + oficiální self-hosted Supabase do `/opt/nexo-supabase`, jednorázově přenese schéma a data z cloudu
a nginx na portu 8080 začne posílat `/auth`, `/rest`, `/realtime`, `/storage` na lokální Supabase.
Web pak dostane klíč z `/etc/nexo/config.js` (přepíše `js/config.js` z repa). Studio (správa DB) je jen v místní síti na portu 8000.

## B) Veřejná VPS (push přes GitHub Actions)

Web je statický (HTML/CSS/JS), seznamka běží na Supabase. Na serveru stačí nginx — žádný Node, PHP ani databáze.
Po nastavení se web nahraje automaticky při každém pushi do `main`.

## 1. Server (jednou, přes SSH jako root nebo se sudo)

```bash
# nginx + certbot (Debian/Ubuntu)
sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx rsync

# uživatel jen pro nasazování
sudo adduser --disabled-password --gecos "" deploy
sudo mkdir -p /var/www/nexo
sudo chown deploy:deploy /var/www/nexo
```

## 2. SSH klíč pro GitHub (na svém počítači)

```bash
ssh-keygen -t ed25519 -C "github-deploy-nexo" -f nexo_deploy -N ""
```

- Obsah `nexo_deploy.pub` přidej na server do `/home/deploy/.ssh/authorized_keys`:
  ```bash
  sudo mkdir -p /home/deploy/.ssh
  sudo sh -c 'cat >> /home/deploy/.ssh/authorized_keys' < nexo_deploy.pub
  sudo chown -R deploy:deploy /home/deploy/.ssh && sudo chmod 700 /home/deploy/.ssh && sudo chmod 600 /home/deploy/.ssh/authorized_keys
  ```
- Obsah `nexo_deploy` (soukromý klíč) vlož do GitHub Secrets jako `SSH_KEY` (krok 3). Nikam jinam ho neposílej.

## 3. GitHub Secrets

Repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Název | Hodnota |
|---|---|
| `SSH_HOST` | IP adresa nebo hostname serveru |
| `SSH_USER` | `deploy` |
| `SSH_KEY` | celý obsah souboru `nexo_deploy` |
| `DEPLOY_PATH` | `/var/www/nexo` |
| `SSH_PORT` | jen pokud SSH neběží na portu 22 |
| `SSH_KNOWN_HOSTS` | doporučeno: výstup `ssh-keyscan VASE-IP` |

## 4. nginx a HTTPS

1. V `deploy/nginx.conf` nahraď `VASE-DOMENA.cz` svou doménou.
2. Zkopíruj na server do `/etc/nginx/sites-available/nexo`, aktivuj a načti:
   ```bash
   sudo ln -s /etc/nginx/sites-available/nexo /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   ```
3. DNS: A záznam domény (a `www`) musí mířit na IP serveru.
4. HTTPS: `sudo certbot --nginx -d VASE-DOMENA.cz -d www.VASE-DOMENA.cz`

## 5. Spuštění

Repo → **Actions → Nasazení na server → Run workflow** (nebo jakýkoli push do `main`).

- Web: `https://VASE-DOMENA.cz/`
- Seznamka: `https://VASE-DOMENA.cz/app/`
