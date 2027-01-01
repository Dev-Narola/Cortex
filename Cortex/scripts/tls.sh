#!/usr/bin/env bash
# Let's Encrypt certificate, made and renewed by the certbot container.
#
#   tls.sh issue <hostname>   the first certificate; nginx must already serve
#                             the HTTP site, where Let's Encrypt looks for the proof
#   tls.sh renew              from cron, weekly; does nothing until 30 days before the end
#
# After "issue", turn TLS on in Cortex/docker/.env:
#   NGINX_SITE=tls
#   CORTEX_PUBLIC_HOST=<hostname>
# and run:  docker compose -f Cortex/docker/docker-compose.prod.yml up -d
set -Eeuo pipefail

CERTBOT=(docker run --rm
    -v /opt/cortex/letsencrypt:/etc/letsencrypt
    -v /opt/cortex/acme:/var/www/certbot
    certbot/certbot)

case "${1:-}" in
    issue)
        host="${2:?usage: tls.sh issue <hostname>}"
        "${CERTBOT[@]}" certonly --webroot -w /var/www/certbot -d "$host" \
            --agree-tos --register-unsafely-without-email --non-interactive
        ;;
    renew)
        "${CERTBOT[@]}" renew --webroot -w /var/www/certbot --quiet
        # nginx reads a new certificate only on a reload. Without one, a reload changes nothing.
        docker exec cortex-nginx nginx -s reload
        ;;
    *)
        echo "usage: tls.sh issue <hostname> | tls.sh renew" >&2
        exit 64
        ;;
esac
