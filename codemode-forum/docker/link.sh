#!/bin/bash
# forum-link: the tunnel of FORUM's roles on big (docker/docker-compose.big.yml). The roles run on a bridge network, and
# rootless Docker keeps them from the host's loopback, where the space (the SSH tunnel to nano, forum-nano-tunnel) and
# FILES' agent port listen. This container opens one SSH connection to the host and forwards exactly those two ports,
# from its own network address, to the roles. The key may forward to these ports and do nothing else
# (authorized_keys: restrict,port-forwarding,permitopen=…; README "Docker").
#
#   FORUM_LINK_TARGET  user@host:port of the host's sshd (required)
#   FORUM_LINK_PORTS   the loopback ports forwarded, separated by blanks (default "4180 4210")
#   /keys/id_ed25519   the key, /keys/known_hosts the host's key (read-only volume)
# On a failure the container ends and Docker starts it again (restart: unless-stopped).
set -euo pipefail
target="${FORUM_LINK_TARGET:?FORUM_LINK_TARGET (user@host:port) is required}"
ports="${FORUM_LINK_PORTS:-4180 4210}"
forwards=()
for p in $ports; do
	[[ "$p" =~ ^[0-9]{1,5}$ ]] || { echo "[link] not a port: $p" >&2; exit 2; }
	forwards+=(-L "0.0.0.0:$p:127.0.0.1:$p")
done
echo "[link] forwarding ${ports} to ${target%%@*}@… over ssh"
exec ssh -N -T \
	-o BatchMode=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=3 \
	-o StrictHostKeyChecking=yes -o UserKnownHostsFile=/keys/known_hosts -o IdentitiesOnly=yes -i /keys/id_ed25519 \
	-o ConnectTimeout=10 -p "${target##*:}" "${forwards[@]}" "${target%:*}"
