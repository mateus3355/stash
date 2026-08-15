import videojs, { VideoJsPlayer } from "video.js";

interface IContinueToggleOptions {
  enabled?: boolean;
}

interface ContinueToggleButtonOptions extends videojs.ComponentOptions {
  continueEnabled: boolean;
}

class ContinueToggleButton extends videojs.getComponent("Button") {
  private continueEnabled: boolean;

  constructor(player: VideoJsPlayer, options: ContinueToggleButtonOptions) {
    super(player, options);
    this.continueEnabled = options.continueEnabled;
    this.updateState();
  }

  buildCSSClass() {
    return `vjs-continue-toggle ${super.buildCSSClass()}`;
  }

  private updateState() {
    if (this.continueEnabled) {
      this.addClass("vjs-continue-toggle-active");
      this.controlText(
        this.localize("Continue to next scene (click to disable)")
      );
    } else {
      this.removeClass("vjs-continue-toggle-active");
      this.controlText(
        this.localize("Continue to next scene (click to enable)")
      );
    }
  }

  handleClick(event: Event) {
    // Prevent the click from bubbling up and affecting the video player
    event.stopPropagation();

    this.continueEnabled = !this.continueEnabled;
    this.updateState();
    this.trigger("continuetoggled", { enabled: this.continueEnabled });
  }

  public setEnabled(enabled: boolean) {
    this.continueEnabled = enabled;
    this.updateState();
  }
}

class ContinueTogglePlugin extends videojs.getPlugin("plugin") {
  private button: ContinueToggleButton;
  private continueEnabled: boolean;
  onToggle: (enabled: boolean) => void = () => {};

  constructor(player: VideoJsPlayer, options?: IContinueToggleOptions) {
    super(player, options);

    this.continueEnabled = options?.enabled ?? false;

    this.button = new ContinueToggleButton(player, {
      continueEnabled: this.continueEnabled,
    });

    player.ready(() => {
      this.ready();
    });
  }

  private ready() {
    // Add button to control bar, before the fullscreen button
    const { controlBar } = this.player;
    const fullscreenToggle = controlBar.getChild("fullscreenToggle");
    if (fullscreenToggle) {
      controlBar.addChild(this.button);
      controlBar.el().insertBefore(this.button.el(), fullscreenToggle.el());
    } else {
      controlBar.addChild(this.button);
    }

    this.button.on("continuetoggled", (_, data: { enabled: boolean }) => {
      this.continueEnabled = data.enabled;
      this.onToggle(this.continueEnabled);
    });
  }

  public getEnabled(): boolean {
    return this.continueEnabled;
  }

  public setEnabled(enabled: boolean) {
    if (this.continueEnabled === enabled) return;
    this.continueEnabled = enabled;
    this.button.setEnabled(enabled);
  }
}

// Register the plugin with video.js.
videojs.registerComponent("ContinueToggleButton", ContinueToggleButton);
videojs.registerPlugin("continueToggle", ContinueTogglePlugin);

declare module "video.js" {
  interface VideoJsPlayer {
    continueToggle: () => ContinueTogglePlugin;
  }
  interface VideoJsPlayerPluginOptions {
    continueToggle?: IContinueToggleOptions;
  }
}

export default ContinueTogglePlugin;
