import {
  GUEST_ATTACHMENT_ROUTE,
  GUEST_MEDIA_ROUTE,
  GUEST_SHARE_PARAM,
  GuestAppTarget,
  GuestResumeRequest,
} from "@t3tools/contracts/guestShare";
import * as SecureRandom from "effect/crypto/SecureRandom";
import { ElectronWindow } from "../../electron/ElectronWindow.ts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as DesktopWebLinks from "../../app/DesktopWebLinks.ts";
import * as IpcChannels from "../channels.ts";
import * as DesktopIpc from "../DesktopIpc.ts";

export const setReady = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.WEB_LINK_READY_CHANNEL,
  payload: Schema.Boolean,
  result: Schema.Void,
  handler: Effect.fn("desktop.ipc.webLinks.setReady")(function* (ready) {
    const webLinks = yield* DesktopWebLinks.DesktopWebLinks;
    yield* webLinks.setRendererReady(ready);
  }),
});

// A guest host serves its own JavaScript. Never load it with the app preload or session.
export const openGuest = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.OPEN_GUEST_CHANNEL,
  payload: Schema.Struct({ ...GuestAppTarget.fields, ...GuestResumeRequest.fields }),
  result: Schema.Boolean,
  handler: Effect.fn("desktop.ipc.webLinks.openGuest")(function* ({ host, shareId, ticket }) {
    const windows = yield* ElectronWindow;
    const random = yield* SecureRandom.SecureRandom;
    const partition = `guest-${yield* random.uuidV4()}`;
    const window = yield* windows.create(
      {
        width: 900,
        height: 800,
        autoHideMenuBar: true,
        webPreferences: {
          partition,
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      },
      { auxiliary: true },
    );
    const contents = window.webContents;
    contents.session.setPermissionRequestHandler((_contents, _permission, callback) =>
      callback(false),
    );
    contents.session.setPermissionCheckHandler(() => false);
    contents.setWindowOpenHandler(({ url }) => {
      const file = URL.parse(url);
      if (
        file?.origin === `https://${host}` &&
        (file.pathname === GUEST_ATTACHMENT_ROUTE || file.pathname === GUEST_MEDIA_ROUTE) &&
        file.searchParams.get(GUEST_SHARE_PARAM) === shareId
      ) {
        contents.downloadURL(url);
      }
      return { action: "deny" };
    });
    contents.on("will-navigate", (event) => event.preventDefault());
    contents.on("will-redirect", (event) => event.preventDefault());
    return yield* Effect.promise(() =>
      window.loadURL(`https://${host}/guest?share=${shareId}#resume=${ticket}`).then(
        () => true,
        () => {
          if (!window.isDestroyed()) window.destroy();
          return false;
        },
      ),
    );
  }),
});
