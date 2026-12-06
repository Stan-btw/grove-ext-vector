declare module 'polybooljs' {
  export interface Poly {
    regions: number[][][];
    inverted: boolean;
  }

  const PolyBool: {
    union(a: Poly, b: Poly): Poly;
    intersect(a: Poly, b: Poly): Poly;
    difference(a: Poly, b: Poly): Poly;
    differenceRev(a: Poly, b: Poly): Poly;
    xor(a: Poly, b: Poly): Poly;
  };

  export default PolyBool;
}
