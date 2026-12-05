#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""逐音对齐：用户谱(1=B) vs 罗文原谱(1=E)，报告音高类是否全对、八度差分布。

用法： python3 tools/octave_delta.py
"""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from songs_data import USER_RAW, REF_RAW
from octave_check import parse_user, parse_ref, user_midi, ref_midi

def align(a, b, keyfn):
    """返回按顺序对齐的 (i, j) 匹配对（LCS）。"""
    n, m = len(a), len(b)
    dp = [[0]*(m+1) for _ in range(n+1)]
    for i in range(n-1, -1, -1):
        ka = keyfn(a[i])
        for j in range(m-1, -1, -1):
            if ka is not None and ka == keyfn(b[j]):
                dp[i][j] = dp[i+1][j+1] + 1
            else:
                dp[i][j] = max(dp[i+1][j], dp[i][j+1])
    pairs = []
    i = j = 0
    while i < n and j < m:
        ka = keyfn(a[i]); kb = keyfn(b[j])
        if ka is not None and ka == kb:
            pairs.append((i, j)); i += 1; j += 1
        elif dp[i+1][j] >= dp[i][j+1]:
            i += 1
        else:
            j += 1
    return pairs, dp[0][0]

if __name__ == "__main__":
    u = parse_user(USER_RAW)
    r = parse_ref(REF_RAW)
    um = user_midi(u, 11)     # 用户谱按 1=B
    rm = ref_midi(r, 4)       # 原谱按 1=E
    pairs, score = align(um, rm, lambda x: x % 12)
    print("aligned pairs:", len(pairs), "/", len(u), " (LCS pitch-class length =", score, ")")
    from collections import Counter
    delta = Counter()
    bad = []
    for i, j in pairs:
        d = (um[i] - rm[j]) // 12
        delta[d] += 1
        if d != 0:
            bad.append((i, um[i], rm[j]))
    print("八度差分布（用户 - 原谱，单位：八度）:", dict(sorted(delta.items())))
    print("八度不同的音个数:", len(bad), " /", len(pairs))
    print("前 20 个八度不同的音（序号, 用户MIDI, 原谱MIDI）:", bad[:20])
