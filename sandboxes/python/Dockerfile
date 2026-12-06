FROM python:3.12-alpine

# Create an unprivileged user to execute untrusted code
RUN addgroup -S runner && adduser -S -G runner -H -s /sbin/nologin runner

# Remove unnecessary package manager tools to shrink attack surface
RUN rm -rf /var/cache/apk/* /usr/share/man /tmp/*

WORKDIR /tmp
USER runner

ENTRYPOINT ["python3", "-I", "-u"]
