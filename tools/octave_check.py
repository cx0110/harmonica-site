#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""核对用户口琴谱与罗文原谱(1=E)的绝对音高(含八度)关系。

用法： python3 tools/octave_check.py
依赖： tools/songs_data.py（由 assets/songs.js 导出）
"""
import re, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

MAJ = {1:0,2:2,3:4,4:5,5:7,6:9,7:11}
LETTERS = "CDEFGAB"
# 与页面 app.js 完全一致的音名表：主音 → 7 个度数的 (字母, 升降)
SCALE_LETTERS = {
    0:[('C',0),('D',0),('E',0),('F',0),('G',0),('A',0),('B',0)],
    1:[('C',1),('D',1),('E',1),('F',1),('G',1),('A',1),('B',1)],
    2:[('D',0),('E',0),('F',1),('G',0),('A',0),('B',0),('C',1)],
    3:[('E',-1),('F',0),('G',0),('A',-1),('B',-1),('C',0),('D',0)],
    4:[('E',0),('F',1),('G',1),('A',0),('B',0),('C',1),('D',1)],
    5:[('F',0),('G',0),('A',0),('B',-1),('C',0),('D',0),('E',0)],
    6:[('F',1),('G',1),('A',1),('B',0),('C',1),('D',1),('E',1)],
    7:[('G',0),('A',0),('B',0),('C',0),('D',0),('E',0),('F',1)],
    8:[('A',-1),('B',-1),('C',-1),('D',-1),('E',-1),('F',0),('G',0)],
    9:[('A',0),('B',0),('C',1),('D',0),('E',0),('F',1),('G',1)],
    10:[('B',-1),('C',0),('D',0),('E',-1),('F',0),('G',0),('A',0)],
    11:[('B',0),('C',1),('D',1),('E',0),('F',1),('G',1),('A',1)],
}
TONIC_LETTER = {0:'C',1:'C',2:'D',3:'E',4:'E',5:'F',6:'F',7:'G',8:'G',9:'A',10:'B',11:'B'}

def pc_of(digit, acc, tonic):
    return (tonic + MAJ[digit] + (1 if acc=='#' else -1 if acc=='b' else 0)) % 12

def letter_of(digit, tonic):
    return SCALE_LETTERS[tonic][digit-1][0]

def octave_of(digit, acc, tonic):
    """与页面 noteSpelled 一致：音名字母序号 >= 主音字母序号 → 同八度，否则高八度。基准八度 4。"""
    L = LETTERS.index(letter_of(digit, tonic))
    T = LETTERS.index(TONIC_LETTER[tonic])
    return 4 if L >= T else 5

def parse_user(text):
    out = []
    text = text.replace("（","(").replace("）",")")
    for line in text.split("\n"):
        i = 0
        while i < len(line):
            c = line[i]
            if c in " ()":
                i += 1; continue
            m = re.match(r"([#b]*)([1-7])(\.*),*", line[i:])
            if m:
                out.append((int(m.group(2)), m.group(1), len(m.group(3))))
                i += m.end(); continue
            i += 1
    return out

def parse_ref(text):
    """参考谱：'·' = 高八度点；'-' 延音；'0' 休止；'|' 分隔符忽略。"""
    out = []
    for line in text.split("\n"):
        line = line.replace("|", " ")
        i = 0
        while i < len(line):
            c = line[i]
            if c.isdigit():
                if c == "0":
                    i += 1; continue
                digit = int(c); i += 1
                octv = 0
                if i < len(line) and line[i] == "·": octv = 1; i += 1
                out.append((digit, "", octv)); continue
            i += 1
    return out

def user_midi(seq, tonic):
    out = []
    for digit, acc, octv in seq:
        pc = pc_of(digit, acc, tonic)
        out.append(60 + pc + (octave_of(digit, acc, tonic) - 4) * 12 + octv * 12)
    return out

def ref_midi(seq, tonic):
    return [60 + pc_of(d, a, tonic) + (octave_of(d, a, tonic) - 4) * 12 + octv * 12
            for d, a, octv in seq]

def lcs(a, b, keyfn):
    n, m = len(a), len(b)
    dp = [[0]*(m+1) for _ in range(n+1)]
    for i in range(n-1, -1, -1):
        ka = keyfn(a[i])
        for j in range(m-1, -1, -1):
            if ka is not None and ka == keyfn(b[j]):
                dp[i][j] = dp[i+1][j+1] + 1
            else:
                dp[i][j] = max(dp[i+1][j], dp[i][j+1])
    return dp[0][0]

if __name__ == "__main__":
    from songs_data import USER_RAW, REF_RAW
    u = parse_user(USER_RAW)
    r = parse_ref(REF_RAW)
    print("user tokens:", len(u), " ref tokens:", len(r))
    rm = ref_midi(r, 4)          # 罗文原谱固定 1=E
    kpc = lambda x: x % 12
    kmid = lambda x: x
    for tonic, name in [(11,"1=B"),(4,"1=E"),(6,"1=F#"),(10,"1=Bb"),(0,"1=C")]:
        um = user_midi(u, tonic)
        print(f"{name}: pitchclass-LCS={lcs(um,rm,kpc)}  exactMIDI-LCS={lcs(um,rm,kmid)}")
    um = user_midi(u, 11)
    print("user@1=B  :", um[:16])
    print("ref @1=E  :", rm[:16])
    print("ref 中 E 的 MIDI 集合:", sorted({x for x in rm if x%12==4}))
    print("user@1=B 的 MIDI 集合:", sorted(set(um)))
    print("user@1=B 音高类集合:", sorted({x%12 for x in um}))
    print("ref @1=E 音高类集合:", sorted({x%12 for x in rm}))
