import videojs, { VideoJsPlayer } from "video.js";
import type { AbLoopOptions, AbLoopPluginApi } from "./util";

export interface AbLoopControlsOptions {
  /**
   * Whether to show the AB loop button.
   * @default false
   */
  enabled?: boolean;
}

function getAbLoopApi(player: VideoJsPlayer) {
  return player.abLoopPlugin as unknown as AbLoopPluginApi | undefined;
}

function formatLoopTime(time: number | false | undefined) {
  if (time === false || time === undefined) return "--:--";
  return videojs.formatTime(time, time);
}

class AbLoopActionItem extends videojs.getComponent("MenuItem") {
  private labelFn: () => string;
  private action: () => void;

  constructor(
    player: VideoJsPlayer,
    labelFn: () => string,
    action: () => void
  ) {
    super(player, { selectable: false, label: labelFn() });
    this.labelFn = labelFn;
    this.action = action;
    this.addClass("vjs-ab-loop-menu-item");

    // items are built once and reused across popup opens, so keep the
    // label fresh even when the change came from elsewhere (hotkey, markers)
    const refresh = () => this.updateLabel();
    player.on("abloopchange", refresh);
    this.on("dispose", () => player.off("abloopchange", refresh));
  }

  updateLabel() {
    const textEl = this.el().querySelector(".vjs-menu-item-text");
    if (textEl) {
      textEl.textContent = this.labelFn();
    }
  }

  handleClick() {
    this.action();
    this.updateLabel();
  }
}

class AbLoopMenuButton extends videojs.getComponent("MenuButton") {
  constructor(player: VideoJsPlayer) {
    super(player);
    this.controlText(this.localize("AB loop"));
  }

  createEl() {
    return videojs.dom.createEl("div", {
      className:
        "vjs-ab-loop-selector vjs-menu-button vjs-menu-button-popup vjs-control vjs-button",
    });
  }

  createItems() {
    // Component sets this.player_ at the very top of its constructor (before
    // createEl/update/createItems run), so this is safe even though
    // createItems() is called synchronously from within super()
    const player = this.player() as unknown as VideoJsPlayer;
    const api = getAbLoopApi(player);
    if (!api) return [];

    const opts = () => api.getOptions();
    const setOpts = (changes: Partial<AbLoopOptions>) =>
      api.setOptions({ ...opts(), ...changes });

    return [
      new AbLoopActionItem(
        player,
        () => `Set start (${formatLoopTime(opts().start)})`,
        () => setOpts({ start: player.currentTime() })
      ),
      new AbLoopActionItem(
        player,
        () => this.localize("Go to start"),
        () => player.currentTime(opts().start || 0)
      ),
      new AbLoopActionItem(
        player,
        () => `Set end (${formatLoopTime(opts().end)})`,
        () => setOpts({ end: player.currentTime() })
      ),
      new AbLoopActionItem(
        player,
        () => this.localize("Go to end"),
        () => {
          const { end } = opts();
          if (end !== false) player.currentTime(end);
        }
      ),
      new AbLoopActionItem(
        player,
        () =>
          opts().enabled
            ? this.localize("Loop: On")
            : this.localize("Loop: Off"),
        () => setOpts({ enabled: !opts().enabled })
      ),
    ];
  }

  setActive(active: boolean) {
    if (active) this.addClass("vjs-ab-loop-active");
    else this.removeClass("vjs-ab-loop-active");
  }
}

class AbLoopControlsPlugin extends videojs.getPlugin("plugin") {
  private menu: AbLoopMenuButton;
  private showButton: boolean;
  private added = false;

  constructor(player: VideoJsPlayer, options?: AbLoopControlsOptions) {
    super(player, options);

    this.menu = new AbLoopMenuButton(player);
    this.showButton = options?.enabled ?? false;

    player.on("ready", () => {
      if (this.showButton) {
        this.addButton();
      }
    });

    player.on("abloopchange", () => {
      const api = getAbLoopApi(player);
      this.menu.setActive(!!api?.getOptions().enabled);
    });

    // manual skips out of the loop range turn the loop off and clear it,
    // rather than silently yanking playback back into the loop. This is the
    // same "outside the range" rule Scene.tsx's onClickMarker already uses
    // for marker clicks, generalized to any seek (scrubber, seek buttons,
    // hotkeys, the native progress bar, ...). The vendor plugin's own
    // auto-loop-back seek, and this menu's "Go to start"/"Go to end"
    // actions, always land exactly on start/end - i.e. inside the range -
    // so they're naturally left alone.
    player.on("seeking", () => {
      const api = getAbLoopApi(player);
      if (!api) return;

      const { start, end, enabled } = api.getOptions();
      const hasLoopRange =
        enabled &&
        typeof start === "number" &&
        typeof end === "number" &&
        Number.isFinite(start) &&
        Number.isFinite(end);
      if (!hasLoopRange) return;

      const time = player.currentTime();
      if (time < Math.min(start, end) || time > Math.max(start, end)) {
        api.setOptions({ start: 0, end: false, enabled: false });
      }
    });
  }

  private addButton() {
    if (this.added) return;
    const { controlBar } = this.player;
    const fullscreenToggle = controlBar.getChild("fullscreenToggle");
    controlBar.addChild(this.menu);
    if (fullscreenToggle) {
      controlBar.el().insertBefore(this.menu.el(), fullscreenToggle.el());
    }
    this.added = true;
  }

  private removeButton() {
    if (!this.added) return;
    const { controlBar } = this.player;
    controlBar.removeChild(this.menu);
    this.added = false;
  }

  public setShowButton(showButton: boolean) {
    if (showButton === this.showButton) return;

    this.showButton = showButton;
    if (showButton) {
      this.addButton();
    } else {
      this.removeButton();
    }
  }
}

// Register the plugin with video.js.
videojs.registerComponent("AbLoopMenuButton", AbLoopMenuButton);
videojs.registerPlugin("abLoopControls", AbLoopControlsPlugin);

declare module "video.js" {
  interface VideoJsPlayer {
    abLoopControls: () => AbLoopControlsPlugin;
  }
  interface VideoJsPlayerPluginOptions {
    abLoopControls?: AbLoopControlsOptions;
  }
}

export default AbLoopControlsPlugin;
