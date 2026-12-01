# Storybook dev image: the workspace toolbox plus Playwright Chromium, so the
# dev server, story tests and the MCP `test-run` tool share one browser.
# Build: docker build --build-arg BASE_IMAGE=<toolbox image> \
#          -t storybook-dev:local apps/storybook/docker
# Run recipe and checks: ../WORKBENCH.md, section 2.
ARG BASE_IMAGE=docker-cfg-toolbox:local
FROM ${BASE_IMAGE}

# Keep equal to the `playwright` pin in ../package.json.
ARG PLAYWRIGHT_VERSION=1.65.1

USER root
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npx -y playwright@${PLAYWRIGHT_VERSION} install --with-deps chromium \
 && chmod -R a+rx /ms-playwright

# Bind mounts need a polling watcher; the defaults suit a 4 GB Node heap.
ENV CHOKIDAR_USEPOLLING=true \
    WATCHPACK_POLLING=1000 \
    NODE_OPTIONS=--max-old-space-size=4096

USER developer
