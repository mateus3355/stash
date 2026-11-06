import { FilterMode, Scene } from "src/core/generated-graphql";
import { ListFilterModel } from "./list-filter/filter";
import { INamedObject } from "src/utils/navigation";

export type QueuedScene = Pick<Scene, "id" | "title" | "date" | "paths"> & {
  performers?: INamedObject[] | null;
  studio?: INamedObject | null;
};

export interface IPlaySceneOptions {
  sceneIndex?: number;
  newPage?: number;
  autoPlay?: boolean;
  continue?: boolean;
  start?: number;
}

export class SceneQueue {
  public query?: ListFilterModel;
  public sceneIDs?: number[];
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
    ret.sceneIDs = sceneIDs.map((v) => Number(v));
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
    } else if (this.sceneIDs && this.sceneIDs.length > 0) {
      for (const id of this.sceneIDs) {
        ret.push(`qs=${id}`);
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
      // must be scene list
      ret.sceneIDs = params.getAll("qs").map((v) => Number(v));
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

export interface ITimedQueueItem {
  sceneID: string;
  start?: number;
}

export interface ITimedQueueOptions {
  autoPlay?: boolean;
  continue?: boolean;
}

/**
 * A queue of (scene, start time) pairs, played one after another - unlike SceneQueue, the
 * same scene id can appear more than once, each at a different start time (e.g. two
 * different markers in the same scene). SceneQueue can't express that: it tracks position by
 * finding a scene's id in its list (currentQueueIndex in Scene.tsx), which is ambiguous the
 * moment that id appears twice. This instead carries its current position explicitly as an
 * index, never inferred by id, specifically so duplicate scene ids work correctly.
 *
 * Deliberately a separate, additive class rather than a change to SceneQueue itself - nothing
 * about the existing by-filter/by-id queue (or its UI, QueueViewer) changes; this is a second,
 * independent kind of queue Scene.tsx also understands, encoded in its own ?tq=/?tqi= params.
 */
export class TimedSceneQueue {
  public items: ITimedQueueItem[];
  public currentIndex: number;

  constructor(items: ITimedQueueItem[], currentIndex: number) {
    this.items = items;
    this.currentIndex = currentIndex;
  }

  // tq is repeated, one per item, each "<sceneID>" or "<sceneID>:<start>" - mirrors
  // SceneQueue's own repeated qs= convention. tqi is the index of the item being viewed now.
  public static fromQueryParameters(
    params: URLSearchParams
  ): TimedSceneQueue | undefined {
    if (!params.has("tq")) return undefined;

    const items = params
      .getAll("tq")
      .map((entry) => {
        const sepIndex = entry.indexOf(":");
        if (sepIndex === -1) return { sceneID: entry };
        const sceneID = entry.slice(0, sepIndex);
        const start = Number(entry.slice(sepIndex + 1));
        return { sceneID, start: Number.isNaN(start) ? undefined : start };
      })
      .filter((item) => item.sceneID);

    if (items.length === 0) return undefined;

    const parsedIndex = Number(params.get("tqi") ?? "0");
    const currentIndex = Number.isNaN(parsedIndex) ? 0 : parsedIndex;

    return new TimedSceneQueue(items, currentIndex);
  }

  public current() {
    return this.items[this.currentIndex];
  }

  public hasNext() {
    return this.currentIndex < this.items.length - 1;
  }

  public hasPrevious() {
    return this.currentIndex > 0;
  }

  private makeQueryParameters(index: number) {
    const ret = this.items.map(
      (item) =>
        `tq=${item.sceneID}${item.start !== undefined ? ":" + item.start : ""}`
    );
    ret.push(`tqi=${index}`);
    return ret.join("&");
  }

  /** The link for a given index in this queue - replaces whichever one is current. */
  public makeLink(index: number, options: ITimedQueueOptions = {}) {
    const item = this.items[index];
    if (!item) return "";

    const params = [this.makeQueryParameters(index)];
    if (item.start !== undefined) {
      params.push(`t=${item.start}`);
    }
    if (options.autoPlay) {
      params.push("autoplay=true");
    }
    if (options.continue !== undefined) {
      params.push("continue=" + options.continue);
    }
    return `/scenes/${item.sceneID}?${params.join("&")}`;
  }
}

export default SceneQueue;
