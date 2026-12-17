# shellcheck shell=sh
# Installed as /etc/profile.d/tavishi.sh. Debian's /etc/profile resets PATH for
# every login shell (`bash -l`, `docker exec <c> bash -l`, ssh, the terminal
# tool's background `bash -lic`), dropping the image's ENV PATH dirs, so bare
# `tavishi` exits 127 there. Put them back in the ENV PATH order; dirs a login
# PATH already lists keep their position.
__tavishi_dirs="/opt/tavishi/.venv/bin /opt/tavishi/bin"
# The tavishi user's ~/.local/bin (profile wrappers, pip --user, uv tool) lives on
# the tavishi-writable data volume: only non-root shells get it, after the venv bin.
[ "$(/usr/bin/id -u)" = 0 ] || __tavishi_dirs="/opt/data/.local/bin $__tavishi_dirs"
for __tavishi_p in $__tavishi_dirs; do
    case ":$PATH:" in
        *":$__tavishi_p:"*) ;;
        *) PATH="$__tavishi_p:$PATH" ;;
    esac
done
unset __tavishi_p __tavishi_dirs
export PATH
