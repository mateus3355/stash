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
      // "<id>" when this entry has no particular start time, or "<id>:<start>" when it does -
      // qi= (the index among these entries that's current) only matters - and is only
      // written - when the caller actually knows it (sceneIndex), since plain scene-id-list
      // queues built before this existed, or without any duplicate ids, work fine without it.
      for (const entry of this.entries) {
        ret.push(
          `qs=${entry.id}${entry.start !== undefined ? ":" + entry.start : ""}`
        );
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
      // must be a scene list - each is "<id>" or "<id>:<start>"
      ret.entries = params.getAll("qs").map((entry) => {
        const sepIndex = entry.indexOf(":");
        if (sepIndex === -1) return { id: Number(entry) };
        const start = Number(entry.slice(sepIndex + 1));
        return {
          id: Number(entry.slice(0, sepIndex)),
          start: Number.isNaN(start) ? undefined : start,
        };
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
