/* XXbiome-ignore @typescript-eslint/naming-convention */

declare module "videojs-abloop" {
  import videojs from "video.js";

  declare function abLoopPlugin(
    window: Window & typeof globalThis,
    player: videojs
  ): abLoopPlugin.Plugin;

  declare namespace abLoopPlugin {
    interface Options {
      start: number | boolean;
      end: number | boolean;
      enabled: boolean;
      loopIfBeforeStart: boolean;
      loopIfAfterEnd: boolean;
      pauseBeforeLooping: boolean;
      pauseAfterLooping: boolean;
    }

    interface OptionsChangeDetails {
      changed: Partial<Record<keyof Options, boolean>>;
      oldOpts: Partial<Options>;
      newOpts: Partial<Options>;
    }

    class Plugin extends videojs.Plugin {
      getOptions(): Options;
      setOptions(o: Options): void;
      // assignable by callers to be notified whenever the loop options change,
      // whether via setOptions() or any other API method
      onOptionsChange?: (
        details: OptionsChangeDetails,
        api: Plugin,
        player: videojs.Player
      ) => void;
    }
  }

  export = abLoopPlugin;

  declare module "video.js" {
    interface VideoJsPlayer {
      abLoopPlugin: abLoopPlugin.Plugin;
    }
  }
}
