import videojs, { VideoJsPlayer } from "video.js";
import { PLAYBACK_RATES } from "./util";

// A generic "action row" for the overflow popup: shows a label (optionally
// live-refreshed off a player event) and runs a callback on click, without
// the "currently selected" radio semantics MenuItem normally implies.
class OverflowActionItem extends videojs.getComponent("MenuItem") {
  private labelFn: () => string;
  private action: () => void;

  constructor(
    player: VideoJsPlayer,
    labelFn: () => string,
    action: () => void,
    refreshOn?: string
  ) {
    super(player, { selectable: false, label: labelFn() });
    this.labelFn = labelFn;
    this.action = action;

    if (refreshOn) {
      const refresh = () => this.updateLabel();
      player.on(refreshOn, refresh);
      this.on("dispose", () => player.off(refreshOn, refresh));
    }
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

// Collapses the playback-rate and quality/source menus into a single
// "more options" popup for narrow screens (see styles.scss), instead of
// duplicating their DOM (which would require moving live components
// between containers). Rate items refresh themselves in place since a
// click on one of them fires the same "ratechange" event that drives the
// refresh; the quality section is rebuilt wholesale on scene navigation
// instead, since the number of available sources can change and switching
// sources from here doesn't itself re-trigger that rebuild.
class MoreOptionsMenuButton extends videojs.getComponent("MenuButton") {
  constructor(player: VideoJsPlayer) {
    super(player);
    this.controlText(this.localize("More options"));

    player.on("sourceschanged", () => this.update());
  }

  createEl() {
    return videojs.dom.createEl("div", {
      className:
        "vjs-more-options-selector vjs-menu-button vjs-menu-button-popup vjs-control vjs-button",
    });
  }

  createItems() {
    // Component sets this.player_ at the very top of its constructor (before
    // createEl/update/createItems run), so this is safe even though
    // createItems() is called synchronously from within super()
    const player = this.player() as unknown as VideoJsPlayer;
    const items: OverflowActionItem[] = [];

    for (const rate of PLAYBACK_RATES) {
      items.push(
        new OverflowActionItem(
          player,
          () => `${rate}x${player.playbackRate() === rate ? " ✓" : ""}`,
          () => player.playbackRate(rate),
          "ratechange"
        )
      );
    }

    const sourceSelector = player.sourceSelector();
    sourceSelector.getSources().forEach((_source, index) => {
      items.push(
        new OverflowActionItem(
          player,
          () => {
            const current = sourceSelector.getSources()[index];
            return current
              ? `${current.label}${current.selected ? " ✓" : ""}`
              : "";
          },
          () => sourceSelector.selectSourceByIndex(index)
        )
      );
    });

    return items;
  }
}

class OverflowMenuPlugin extends videojs.getPlugin("plugin") {
  private menu: MoreOptionsMenuButton;

  constructor(player: VideoJsPlayer) {
    super(player);

    this.menu = new MoreOptionsMenuButton(player);

    player.on("ready", () => {
      const { controlBar } = player;
      const fullscreenToggle = controlBar.getChild("fullscreenToggle");
      controlBar.addChild(this.menu);
      if (fullscreenToggle) {
        controlBar.el().insertBefore(this.menu.el(), fullscreenToggle.el());
      }
    });
  }
}

// Register the plugin with video.js.
videojs.registerComponent("MoreOptionsMenuButton", MoreOptionsMenuButton);
videojs.registerPlugin("overflowMenu", OverflowMenuPlugin);

declare module "video.js" {
  interface VideoJsPlayer {
    overflowMenu: () => OverflowMenuPlugin;
  }
  interface VideoJsPlayerPluginOptions {
    overflowMenu?: object;
  }
}

export default OverflowMenuPlugin;
