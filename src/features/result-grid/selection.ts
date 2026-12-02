export type CellPos = { row: number; col: number };
export type CellRange = { anchor: CellPos; focus: CellPos };
export type Bounds = { r0: number; r1: number; c0: number; c1: number };
export type Selection = { active: CellRange; others: readonly CellRange[] };
export type RowInterval = { from: number; to: number };

export function boundsOf(range: CellRange): Bounds {
    return {
        r0: Math.min(range.anchor.row, range.focus.row),
        r1: Math.max(range.anchor.row, range.focus.row),
        c0: Math.min(range.anchor.col, range.focus.col),
        c1: Math.max(range.anchor.col, range.focus.col),
    };
}

export function single(range: CellRange): Selection {
    return { active: range, others: [] };
}

export function addRange(selection: Selection | null, range: CellRange): Selection {
    return selection
        ? { active: range, others: [...selection.others, selection.active] }
        : single(range);
}

export function extendActive(selection: Selection, focus: CellPos): Selection {
    return { ...selection, active: { anchor: selection.active.anchor, focus } };
}

export function selectionBounds(selection: Selection | null): Bounds[] {
    return selection ? [...selection.others, selection.active].map(boundsOf) : [];
}

export function containsCell(areas: readonly Bounds[], row: number, col: number): boolean {
    return areas.some(
        (area) => row >= area.r0 && row <= area.r1 && col >= area.c0 && col <= area.c1,
    );
}

export function containsRow(areas: readonly Bounds[], row: number): boolean {
    return areas.some((area) => row >= area.r0 && row <= area.r1);
}

export function isRowFullySelected(
    areas: readonly Bounds[],
    row: number,
    columnCount: number,
): boolean {
    return areas.some(
        (area) => row >= area.r0 && row <= area.r1 && area.c0 === 0 && area.c1 >= columnCount - 1,
    );
}

export function coversFullRows(areas: readonly Bounds[], columnCount: number): boolean {
    return areas.length > 0 && areas.every((area) => area.c0 === 0 && area.c1 >= columnCount - 1);
}

export function rowIntervals(areas: readonly Bounds[]): RowInterval[] {
    const sorted = [...areas].sort((a, b) => a.r0 - b.r0);
    const merged: RowInterval[] = [];
    for (const area of sorted) {
        const last = merged.at(-1);
        if (last && area.r0 <= last.to + 1) {
            last.to = Math.max(last.to, area.r1);
        } else {
            merged.push({ from: area.r0, to: area.r1 });
        }
    }
    return merged;
}

export function countRows(intervals: readonly RowInterval[]): number {
    return intervals.reduce((sum, interval) => sum + interval.to - interval.from + 1, 0);
}

export function rowList(intervals: readonly RowInterval[]): number[] {
    const rows: number[] = [];
    for (const interval of intervals) {
        for (let row = interval.from; row <= interval.to; row += 1) {
            rows.push(row);
        }
    }
    return rows;
}

export function sharedColumns(areas: readonly Bounds[]): number[] | null {
    const first = areas[0];
    if (!first || areas.some((area) => area.c0 !== first.c0 || area.c1 !== first.c1)) {
        return null;
    }
    const columns: number[] = [];
    for (let col = first.c0; col <= first.c1; col += 1) {
        columns.push(col);
    }
    return columns;
}

function rangeOf(r0: number, r1: number, c0: number, c1: number): CellRange {
    return { anchor: { row: r0, col: c0 }, focus: { row: r1, col: c1 } };
}

function subtract(range: CellRange, cut: Bounds): CellRange[] {
    const area = boundsOf(range);
    const r0 = Math.max(area.r0, cut.r0);
    const r1 = Math.min(area.r1, cut.r1);
    const c0 = Math.max(area.c0, cut.c0);
    const c1 = Math.min(area.c1, cut.c1);
    if (r0 > r1 || c0 > c1) {
        return [range];
    }
    const parts: CellRange[] = [];
    if (area.r0 < r0) {
        parts.push(rangeOf(area.r0, r0 - 1, area.c0, area.c1));
    }
    if (area.c0 < c0) {
        parts.push(rangeOf(r0, r1, area.c0, c0 - 1));
    }
    if (c1 < area.c1) {
        parts.push(rangeOf(r0, r1, c1 + 1, area.c1));
    }
    if (r1 < area.r1) {
        parts.push(rangeOf(r1 + 1, area.r1, area.c0, area.c1));
    }
    return parts;
}

function removeArea(selection: Selection, cut: Bounds): Selection | null {
    const remaining = [...selection.others, selection.active].flatMap((range) =>
        subtract(range, cut),
    );
    const active = remaining.pop();
    return active ? { active, others: remaining } : null;
}

export function removeRow(selection: Selection, row: number): Selection | null {
    return removeArea(selection, { r0: row, r1: row, c0: 0, c1: Number.MAX_SAFE_INTEGER });
}

export function removeCell(selection: Selection, cell: CellPos): Selection | null {
    return removeArea(selection, { r0: cell.row, r1: cell.row, c0: cell.col, c1: cell.col });
}
