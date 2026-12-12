import type { StoryPage } from "./moru-encounter";

export interface NovelBeat {
  speaker?: string;
  text: string;
  next?: string;
  choices?: { label: string; to: string }[];
  touch?: boolean;
}

export const ENCOUNTER_SCRIPT: Record<StoryPage, Record<string, NovelBeat>> = {
  window: {
    start: { text: "창문을 열고, 소리가 난 쪽으로 나가 본다.", next: "path" },
  },
  path: {
    start: { text: "뚜벅, 뚜벅.", next: "rustle" },
    rustle: { text: "바스락. 나는 멈췄는데, 길섶에서 한 번 더 소리가 난다.", next: "wonder" },
    wonder: {
      speaker: "나",
      text: "…어? 뭐지?",
      choices: [
        { label: "풀숲을 살펴본다", to: "partGrass" },
        { label: "잠시 귀를 기울인다", to: "listen" },
      ],
    },
    partGrass: { text: "쪼그려 앉아 긴 풀을 가른다. 소맷부리가 이슬에 젖는다.", next: "egg" },
    listen: { text: "숨을 죽인다. 바스락, 톡. 발치에서 풀잎 하나가 소리에 맞춰 들썩인다.", next: "egg" },
  },
  egg: {
    start: { text: "풀잎 밑에 작은 알이 있다. 껍데기에 붙은 마른 잎이 숨 쉬듯 오르내린다.", next: "pause" },
    pause: {
      speaker: "나",
      text: "아까부터 여기 있었니?",
      choices: [
        { label: "손끝을 대 본다", to: "reply" },
        { label: "곁에 조금 더 머문다", to: "sit" },
      ],
    },
    sit: { text: "흙 묻은 운동화 한 켤레가 곁을 스친다. 발소리가 멀어지고 나서야 풀숲에 손을 넣는다.", next: "reply" },
    reply: { text: "손끝 바로 밑에서 톡. 손가락을 조금 옮기자, 이번엔 그 자리에서 톡.", touch: true, next: "take" },
    take: {
      text: "이 알을 주워 가겠습니까?",
      choices: [
        { label: "품에 안고 집으로 간다", to: "home" },
        { label: "그대로 둘까 망설인다", to: "hesitate" },
      ],
    },
    hesitate: { text: "손을 거두자 풀잎이 알을 도로 덮는다. 두 걸음만 물러나도 그 자리가 보이지 않는다.", next: "take" },
  },
  home: {
    start: { text: "낡은 방 한쪽, 수건을 깐 작은 상자에 알이 누워 있다.", next: "lamp" },
    lamp: {
      text: "책상 등을 상자 쪽으로 기울인다. 손등으로 짚어 보니 수건이 미지근하다.",
      choices: [{ label: "알을 두 손으로 감싼다", to: "incubator" }],
    },
  },
  incubator: {
    start: { text: "오목하게 모은 두 손에, 안쪽에서도 무언가 가만히 기대 온다.", next: "crack" },
    crack: { text: "딱. 가느다란 금 사이로 코끝이 비친다. 나올 자리를 조금 내어 준다.", next: "hatch" },
  },
  hatch: {
    start: { text: "작은 아이가 껍데기를 밀고 나온다. 첫발부터 수건 주름에 걸려 주춤한다.", next: "steady" },
    steady: { speaker: "나", text: "천천히. 여기, 내 손.", next: "recognize" },
    recognize: { text: "아이가 내 손가락에 코끝을 댄다. 톡, 톡. 풀숲에서 들었던 꼭 그 박자다.", next: "hello" },
    hello: { speaker: "나", text: "안녕, 모루.", next: "complete" },
  },
};
