FROM node:22-alpine

# Create an unprivileged user to execute untrusted code
RUN addgroup -S runner && adduser -S -G runner -H -s /sbin/nologin runner

# Remove package managers not needed for runtime execution
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /opt/yarn* /var/cache/apk/* /tmp/*

WORKDIR /tmp
USER runner

ENTRYPOINT ["node"]
