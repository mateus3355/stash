import { FilterMode, Scene } from "src/core/generated-graphql";
import { ListFilterModel } from "./list-filter/filter";
import { INamedObject } from "src/utils/navigation";

export type QueuedScene = Pick<Scene, "id" | "title" | "date" | "paths"> & {
  performers?: INamedObject[] | null;
  studio?: INamedObject | null;
  // This entry's own start time within the queue, if it has one - set when the same scene
  // appears more than once (e.g. two different markers in it), each at its own point.
  // Nothing to do with resuming playback; purely which moment this *queue entry* is.
  queueStart?: number;
};

export interface IPlaySceneOptions {
  sceneIndex?: number;
  newPage?: number;
  autoPlay?: boolean;
  continue?: boolean;
  start?: number;
}

export interface ISceneQueueEntry {
  id: number;
  // This entry's own start time, if it has one - see QueuedScene.queueStart. The same id can
  // appear more than once among a SceneQueue's entries, each with a different start.
  start?: number;
}

export class SceneQueue {
  public query?: ListFilterModel;
  public entries?: ISceneQueueEntry[];
  private originalQueryPage?: number;
  private originalQueryPageSize?: number;

  public static fromListFilterModel(filter: ListFilterModel) {
    const ret = new SceneQueue();

    const filterCopy = filter.clone();
    filterCopy.itemsPerPage = 40;

    ret.originalQueryPage = filter.currentPage;
    ret.originalQueryPageSize = filter.itemsPerPage;

    ret.query = filterCopy;
    return ret;
  }

  public static fromSceneIDList(sceneIDs: string[]) {
    const ret = new SceneQueue();
    ret.entries = sceneIDs.map((v) => ({ id: Number(v) }));
    return ret;
  }

  /**
   * A queue of (scene, start time) entries - unlike a plain fromSceneIDList queue, the same
   * scene id can appear more than once, each at its own start time (e.g. two different
   * markers in the same scene). Position among these entries is always tracked explicitly as
   * an index (the qi= param, see makeQueryParameters/currentQueueIndex in Scene.tsx) rather
   * than found by scene id, specifically so that duplicate ids resolve correctly.
   */
  public static fromSceneIDTimeList(
    items: { id: string; start?: number }[]
  ) {
    const ret = new SceneQueue();
    ret.entries = items.map((item) => ({
      id: Number(item.id),
      start: item.start,
    }));
    return ret;
  }

  private makeQueryParameters(sceneIndex?: number, page?: number) {
    const ret: string[] = [];

    if (this.query) {
      const queryParams = this.query.getEncodedParams();

      if (queryParams.sortby) {
        ret.push(`qsort=${queryParams.sortby}`);
      }
      if (queryParams.sortdir) {
        ret.push(`qsortd=${queryParams.sortdir}`);
      }
      if (queryParams.q) {
        ret.push(`qfq=${queryParams.q}`);
      }
      for (const c of queryParams.c ?? []) {
        ret.push(`qfc=${c}`);
      }

      let qfp = queryParams.p ?? "1";
      if (page !== undefined) {
        qfp = String(page);
      } else if (
        sceneIndex !== undefined &&
        this.originalQueryPage !== undefined &&
        this.originalQueryPageSize !== undefined
      ) {
        // adjust page to be correct for the index
        const filterIndex =
          sceneIndex +
          (this.originalQueryPage - 1) * this.originalQueryPageSize;
        const newPage = Math.floor(filterIndex / this.query.itemsPerPage) + 1;
        qfp = String(newPage);
      }
      ret.push(`qfp=${qfp}`);
    } else if (this.entries && this.entries.length > 0) {
      // qs= is always the *deduplicated* list of scene ids, one each - never a literal
      // repeat, and never "<id>:<start>" combined into one value. Both matter for things
      // that parse qs= as a bare id list on their own (not through this class): a Stash TV
      // submodule vendors an older copy of this file and both (a) reads entry.sceneIDs via
      // Number(v) on each qs= value - "<id>:<start>" combined would be NaN - and (b) feeds
      // that straight into Stash's own scene_ids filter, whose backend validation
      // (internal/api/input.go, validateIDList) outright rejects a literal duplicate id with
      // an error, which a repeated qs= would be for the same scene twice.
      //
      // When every entry is a different scene, qs= can just list them directly, in order -
      // nothing to disambiguate, so a plain id-list queue's URL (e.g. "Play Selected") is
      // completely unchanged from before any of this existed. A per-entry start time (if any
      // entry has one) goes in a second, equal-length qt= list, aligned with qs= by position.
      //
      // When the same scene *does* appear more than once, qs= can still only ever list it
      // once - so the actual ordered sequence (including repeats) goes in qe= instead, one
      // entry per queue position as "<index into qs=>:<start-or-nothing>". Anything that
      // doesn't know qe= exists - including that Stash TV code - just never looks at it and
      // works off the deduplicated qs= list alone: a degraded (no repeats, no per-entry
      // start) but valid, crash-free/error-free fallback instead of broken data or a
      // rejected request. qi= (the index among the *actual* entries, including repeats, that
      // one is current) is likewise additive, only written when the caller knows it
      // (sceneIndex).
      const ids = this.entries.map((e) => e.id);
      const uniqueIds = Array.from(new Set(ids));
      const hasDuplicates = uniqueIds.length !== ids.length;
      const hasAnyStart = this.entries.some((e) => e.start !== undefined);

      if (!hasDuplicates) {
        for (const entry of this.entries) {
          ret.push(`qs=${entry.id}`);
        }
        if (hasAnyStart) {
          for (const entry of this.entries) {
            ret.push(`qt=${entry.start !== undefined ? entry.start : ""}`);
          }
        }
      } else {
        for (const uniqueId of uniqueIds) {
          ret.push(`qs=${uniqueId}`);
        }
        for (const entry of this.entries) {
          const uniqueIndex = uniqueIds.indexOf(entry.id);
          ret.push(
            `qe=${uniqueIndex}${entry.start !== undefined ? ":" + entry.start : ""}`
          );
        }
      }

      if (sceneIndex !== undefined) {
        ret.push(`qi=${sceneIndex}`);
      }
    }

    return ret.join("&");
  }

  public static fromQueryParameters(params: URLSearchParams) {
    const ret = new SceneQueue();

    if (params.has("qfp")) {
      const translated = {
        sortby: params.get("qsort"),
        sortdir: params.get("qsortd"),
        q: params.get("qfq"),
        p: params.get("qfp"),
        c: params.getAll("qfc"),
      };
      const decoded = ListFilterModel.decodeParams(translated);
      const query = new ListFilterModel(FilterMode.Scenes);
      query.configureFromDecodedParams(decoded);
      ret.query = query;
    } else if (params.has("qs")) {
      // must be a scene list - qs= is always deduplicated (see makeQueryParameters). qe=,
      // when present, is the *actual* ordered sequence (including repeats), each referencing
      // qs= by index; otherwise qs= itself already is that sequence (no repeats), with qt= as
      // an optional parallel list of each entry's own start time, aligned by position.
      const uniqueIds = params.getAll("qs").map((v) => Number(v));
      if (params.has("qe")) {
        ret.entries = params
          .getAll("qe")
          .map((entry): ISceneQueueEntry | undefined => {
            const sepIndex = entry.indexOf(":");
            const idxStr = sepIndex === -1 ? entry : entry.slice(0, sepIndex);
            const id = uniqueIds[Number(idxStr)];
            if (id === undefined) return undefined;
            if (sepIndex === -1) return { id };
            const start = Number(entry.slice(sepIndex + 1));
            return Number.isNaN(start) ? { id } : { id, start };
          })
          .filter((e): e is ISceneQueueEntry => e !== undefined);
      } else {
        const starts = params.has("qt") ? params.getAll("qt") : undefined;
        ret.entries = uniqueIds.map((id, i): ISceneQueueEntry => {
          const startStr = starts?.[i];
          if (!startStr) return { id };
          const start = Number(startStr);
          return Number.isNaN(start) ? { id } : { id, start };
        });
      }
    }

    return ret;
  }

  public makeLink(sceneID: string, options: IPlaySceneOptions) {
    const params = [
      this.makeQueryParameters(options.sceneIndex, options.newPage),
    ];
    if (options.autoPlay) {
      params.push("autoplay=true");
    }
    if (options.continue !== undefined) {
      params.push("continue=" + options.continue);
    }
    if (options.start !== undefined) {
      params.push("t=" + options.start);
    }
    return `/scenes/${sceneID}${params.length ? "?" + params.join("&") : ""}`;
  }
}

export default SceneQueue;
