FROM alpine:3.20

# Install minimal g++ toolchain and standard C++ library
RUN apk add --no-cache g++ musl-dev \
    && addgroup -S runner && adduser -S -G runner -H -s /sbin/nologin runner \
    && rm -rf /var/cache/apk/* /usr/share/man /tmp/*

WORKDIR /tmp
USER runner

ENTRYPOINT ["/bin/sh", "-c"]
