// Homebrew seasonal [low, normal, high] in °C, not canonical DMG temperatures.
// "other" is used by calendars without a recognizable four-season cycle.
export const regions = {
    icewindDale: {
        winter: [-55, -32, -14], spring: [-32, -15, 2], summer: [-10, 4, 14],
        autumn: [-30, -10, 4], other: [-45, -14, 12]
    },
    silverMarches: {
        winter: [-35, -14, 1], spring: [-12, 5, 18], summer: [4, 17, 29],
        autumn: [-12, 5, 18], other: [-25, 4, 25]
    },
    neverwinter: {
        winter: [-6, 6, 16], spring: [1, 12, 23], summer: [9, 20, 31],
        autumn: [0, 11, 22], other: [-5, 12, 28]
    },
    waterdeep: {
        winter: [-12, 3, 14], spring: [-2, 11, 24], summer: [9, 21, 33],
        autumn: [-2, 12, 23], other: [-8, 12, 30]
    },
    baldursGate: {
        winter: [-5, 8, 19], spring: [3, 15, 27], summer: [12, 24, 36],
        autumn: [2, 15, 27], other: [-2, 16, 33]
    },
    dalelands: {
        winter: [-24, -6, 8], spring: [-5, 10, 24], summer: [8, 23, 36],
        autumn: [-6, 10, 23], other: [-16, 10, 32]
    },
    cormyr: {
        winter: [-16, 0, 13], spring: [-2, 13, 27], summer: [12, 25, 39],
        autumn: [-2, 13, 25], other: [-10, 13, 34]
    },
    anauroch: {
        winter: [-12, 8, 23], spring: [4, 23, 40], summer: [19, 38, 53],
        autumn: [3, 22, 38], other: [-5, 23, 45]
    },
    calimshan: {
        winter: [4, 17, 29], spring: [12, 26, 39], summer: [23, 37, 49],
        autumn: [13, 26, 40], other: [6, 27, 44]
    },
    chult: {
        winter: [19, 27, 36], spring: [21, 29, 39], summer: [23, 31, 42],
        autumn: [21, 28, 38], other: [19, 29, 42]
    }
};
