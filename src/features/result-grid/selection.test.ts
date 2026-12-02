import {
    addRange,
    containsCell,
    containsRow,
    countRows,
    coversFullRows,
    extendActive,
    isRowFullySelected,
    removeCell,
    removeRow,
    rowIntervals,
    rowList,
    selectionBounds,
    sharedColumns,
    single,
    type CellRange,
} from "./selection";

const cellRange = (r0: number, c0: number, r1 = r0, c1 = c0): CellRange => ({
    anchor: { row: r0, col: c0 },
    focus: { row: r1, col: c1 },
});

const rowRange = (from: number, to: number, lastCol = 3): CellRange => ({
    anchor: { row: from, col: 0 },
    focus: { row: to, col: lastCol },
});

describe("multi-range selection", () => {
    it("keeps earlier ranges when a range is added", () => {
        const selection = addRange(single(rowRange(1, 1)), rowRange(5, 5));
        const areas = selectionBounds(selection);
        expect(containsRow(areas, 1)).toBe(true);
        expect(containsRow(areas, 5)).toBe(true);
        expect(containsRow(areas, 3)).toBe(false);
        expect(selection.active).toEqual(rowRange(5, 5));
    });

    it("extends only the active range", () => {
        const selection = extendActive(addRange(single(rowRange(0, 0)), rowRange(4, 4)), {
            row: 6,
            col: 3,
        });
        expect(rowList(rowIntervals(selectionBounds(selection)))).toEqual([0, 4, 5, 6]);
    });

    it("matches cells inside any range", () => {
        const selection = addRange(single(cellRange(0, 0)), cellRange(2, 2, 3, 3));
        const areas = selectionBounds(selection);
        expect(containsCell(areas, 0, 0)).toBe(true);
        expect(containsCell(areas, 3, 2)).toBe(true);
        expect(containsCell(areas, 1, 1)).toBe(false);
        expect(coversFullRows(areas, 4)).toBe(false);
    });

    it("shares columns only when every range spans the same columns", () => {
        expect(
            sharedColumns(selectionBounds(addRange(single(rowRange(0, 0)), rowRange(5, 6)))),
        ).toEqual([0, 1, 2, 3]);
        expect(
            sharedColumns(
                selectionBounds(addRange(single(cellRange(0, 0, 1, 1)), cellRange(4, 3))),
            ),
        ).toBeNull();
        expect(sharedColumns([])).toBeNull();
    });

    it("merges overlapping and adjacent row intervals", () => {
        const selection = addRange(
            addRange(single(rowRange(8, 9)), rowRange(0, 2)),
            rowRange(3, 4),
        );
        const intervals = rowIntervals(selectionBounds(selection));
        expect(intervals).toEqual([
            { from: 0, to: 4 },
            { from: 8, to: 9 },
        ]);
        expect(countRows(intervals)).toBe(7);
    });

    it("detects full row selections", () => {
        const areas = selectionBounds(addRange(single(rowRange(0, 0)), rowRange(3, 3)));
        expect(coversFullRows(areas, 4)).toBe(true);
        expect(isRowFullySelected(areas, 3, 4)).toBe(true);
        expect(isRowFullySelected(areas, 2, 4)).toBe(false);
    });

    it("splits a range when a row inside it is removed", () => {
        const selection = removeRow(single(rowRange(0, 4)), 2);
        expect(selection).not.toBeNull();
        expect(rowList(rowIntervals(selectionBounds(selection)))).toEqual([0, 1, 3, 4]);
        expect(coversFullRows(selectionBounds(selection), 4)).toBe(true);
    });

    it("returns null when the last row is removed", () => {
        expect(removeRow(single(rowRange(2, 2)), 2)).toBeNull();
    });

    it("removes a single cell and keeps every other cell of the range", () => {
        const selection = removeCell(single(cellRange(0, 0, 2, 2)), { row: 1, col: 1 });
        const areas = selectionBounds(selection);
        for (let row = 0; row <= 2; row += 1) {
            for (let col = 0; col <= 2; col += 1) {
                expect(containsCell(areas, row, col)).toBe(!(row === 1 && col === 1));
            }
        }
        expect(containsCell(areas, 3, 1)).toBe(false);
    });

    it("removes a cell from every overlapping range", () => {
        const selection = removeCell(addRange(single(rowRange(0, 1)), cellRange(1, 2)), {
            row: 1,
            col: 2,
        });
        expect(containsCell(selectionBounds(selection), 1, 2)).toBe(false);
        expect(removeCell(single(cellRange(4, 4)), { row: 4, col: 4 })).toBeNull();
    });
});
