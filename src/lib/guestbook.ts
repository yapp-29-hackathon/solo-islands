import { CHRISTMAS_ID } from "./islands";

/**
 * 섬마다 하나씩 서 있는 크리스마스 트리. 누구든(어느 섬 주민이든) 오너먼트에 한 줄을 적어 걸어 방명록을 남긴다.
 * 트리 이름과 질문은 섬 컨셉에 맞춘다. 서버와 브라우저가 함께 쓰므로 그림이나 브라우저 코드는 두지 않는다.
 */
export type GuestbookEntry = {
  id: string;
  /** 방명록을 건 트리가 있는 섬 (크리스마스섬 포함) */
  island_id: string;
  resident_id: string;
  nickname: string;
  /** 쓴 사람이 사는 섬 */
  from_island: string;
  body: string;
  /** ORNAMENTS 번호 */
  ornament: number;
  created_at: string;
};

export const GUESTBOOK_MAX = 100;

/** 오너먼트 모양 (번호는 DB에 저장되므로 순서를 바꾸지 않는다) */
export const ORNAMENTS = ["🔴", "⭐", "🔔", "❄️", "🎁", "🍬"] as const;

export type Tree = {
  /** 트리 이름 */
  title: string;
  /** 무엇을 적어 걸면 좋은지 묻는 한 줄 */
  prompt: string;
  /** 입력창 예시 */
  placeholder: string;
};

export const TREES: Record<string, Tree> = {
  [CHRISTMAS_ID]: {
    title: "광장 대형 트리",
    prompt: "모든 섬 주민이 함께 꾸미는 트리예요. 다른 섬 솔로들에게 크리스마스 인사를 적어 걸어 주세요.",
    placeholder: "예) 다들 메리 크리스마스! 우리끼리라도 따뜻하게 보내요",
  },
  muindo: {
    title: "구조 신호 트리",
    prompt: "무인도에 들른 흔적을 남겨 주세요. 오너먼트 하나도 이 섬엔 큰 구조 신호예요.",
    placeholder: "예) 여기 사람 있어요! 공대 4년 차 생존 중",
  },
  bappeu: {
    title: "야근 트리",
    prompt: "오늘 하루 수고한 바쁘섬 사람들에게 응원 한 줄 결재 올려 주세요.",
    placeholder: "예) 오늘도 야근하신 분들 결재 승인! 내일은 칼퇴하세요",
  },
  doneops: {
    title: "알뜰 트리",
    prompt: "돈 안 드는 크리스마스 꿀팁이나 텅장 동지에게 하는 응원을 걸어 주세요.",
    placeholder: "예) 편의점 케이크 반값은 25일 밤 10시 이후!",
  },
  annaga: {
    title: "이불 속 트리",
    prompt: "밖에 안 나가도 괜찮아요. 집에서 보내는 오늘 밤 계획을 걸어 주세요.",
    placeholder: "예) 귤 한 박스랑 이불이면 완벽한 크리스마스",
  },
  sosim: {
    title: "소심한 쪽지 트리",
    prompt: "말로는 못 했던 한마디, 여기엔 오너먼트에 적어 슬쩍 걸어도 돼요.",
    placeholder: "예) 먼저 말 걸어 줘서 고마웠다고 말하고 싶었어요",
  },
  kkadarop: {
    title: "까다로운 심사 트리",
    prompt: "기준 확실한 분들의 섬이에요. 올해 크리스마스에 별점과 한 줄 평을 남겨 주세요.",
    placeholder: "예) ★★★☆☆ 트리는 예쁜데 같이 볼 사람이 없음",
  },
  motij: {
    title: "추억 트리",
    prompt: "보내지 못한 마음은 여기 걸어 두고 가요. 파도가 대신 가져갈 거예요.",
    placeholder: "예) 작년 이맘때가 생각나지만, 올해의 나도 괜찮아",
  },
  baraman: {
    title: "고백 연습 트리",
    prompt: "언젠가 할 고백을 미리 연습해 보세요. 이름은 빼고요!",
    placeholder: "예) 내년 크리스마스엔 꼭 먼저 말 걸게요",
  },
  sseom: {
    title: "썸 일지 트리",
    prompt: "시작은 있었는데 끝이 없던 썸 이야기, 어디까지 가 봤는지 남겨 주세요.",
    placeholder: "예) 3주 연락하다 읽씹… 다음 썸은 꼭 끝까지",
  },
  choeae: {
    title: "최애 트리",
    prompt: "마음이 꽉 찬 섬이에요. 내 최애에게 보내는 크리스마스 인사를 걸어 주세요.",
    placeholder: "예) 올해도 무대 보여 줘서 고마워, 메리 크리스마스!",
  },
  honja: {
    title: "혼자 꾸민 트리",
    prompt: "혼자서도 충분히 즐거운 크리스마스 꿀팁을 나눠 주세요.",
    placeholder: "예) 혼자 영화관 맨 뒷자리, 생각보다 최고예요",
  },
  gwichan: {
    title: "대충 트리",
    prompt: "길게 안 써도 돼요. 한 글자만 걸고 가도 충분해요.",
    placeholder: "예) ㅎㅇ",
  },
  moreu: {
    title: "물음표 트리",
    prompt: "왜 솔로인지 모르겠다면, 서로의 이유를 같이 추측해 봐요.",
    placeholder: "예) 아마 타이밍? 아니면 그냥 운명이 아직 안 온 걸로",
  },
};
