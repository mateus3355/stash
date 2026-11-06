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
      // qs= stays a plain "<id>" per entry, exactly as before this had any notion of a start
      // time - never "<id>:<start>" combined into one value. Several things parse qs= as a
      // bare id list on their own (not through this class): e.g. a Stash TV submodule vendors
      // an older copy of this file and reads entry.sceneIDs via Number(v) on each qs= value,
      // which combining the start into it would turn into NaN. A per-entry start instead goes
      // in a second, separate, equal-length qt= list (qt=<start>, or qt= with nothing after
      // the "=" for an entry with no particular start, to keep both lists aligned by
      // position) - only written at all when at least one entry actually has one, so a plain
      // id-list queue's URL is completely unchanged from before. Anything that doesn't know
      // about qt= - including that older Stash TV copy - just never looks at it and keeps
      // working off qs= alone, degraded (no per-entry start, duplicate ids collapse) but not
      // broken. qi= (the index among these entries that's current) is similarly additive,
      // only written when the caller actually knows it (sceneIndex).
      const hasAnyStart = this.entries.some((e) => e.start !== undefined);
      for (const entry of this.entries) {
        ret.push(`qs=${entry.id}`);
      }
      if (hasAnyStart) {
        for (const entry of this.entries) {
          ret.push(`qt=${entry.start !== undefined ? entry.start : ""}`);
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
      // must be a scene list - qt= (see makeQueryParameters) is a second, equal-length list
      // of each entry's own start time, aligned with qs= by position; absent entirely for a
      // plain id-list queue with no start times at all.
      const ids = params.getAll("qs");
      const starts = params.has("qt") ? params.getAll("qt") : undefined;
      ret.entries = ids.map((idStr, i) => {
        const id = Number(idStr);
        const startStr = starts?.[i];
        if (!startStr) return { id };
        const start = Number(startStr);
        return { id, start: Number.isNaN(start) ? undefined : start };
      });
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
