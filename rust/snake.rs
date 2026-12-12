#[cfg(target_arch = "wasm32")]
use wasm_bindgen::prelude::*;

// One column per calendar week. Directions run clockwise from east.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
pub struct CalendarSnake {
    width: usize,
    trail: Vec<usize>,
    food: Vec<u32>,
    heading: u8,
    turn: Option<u8>,
    points: u32,
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
impl CalendarSnake {
    #[cfg_attr(target_arch = "wasm32", wasm_bindgen(constructor))]
    pub fn new(mut food: Vec<u32>) -> Self {
        assert!(food.len() >= 56 && food.len().is_multiple_of(7));
        let width = food.len() / 7;
        // Aim at a recent active day, leaving room for the tail.
        let target = (5..width)
            .rev()
            .flat_map(|x| [3, 2, 4, 1, 5, 0, 6].map(|y| y * width + x))
            .find(|&i| food[i] > 0 && food[i - 5..i - 2].iter().all(|n| *n == 0))
            .unwrap_or(3 * width + width - 2);
        let trail = vec![target - 3, target - 4, target - 5];
        for &index in &trail {
            food[index] = 0;
        }
        // A quiet week can still be played.
        if food.iter().all(|&count| count == 0) {
            for row in [1, 3, 5] {
                food[row * width + width - 2] = 1;
            }
        }
        Self {
            width,
            trail,
            food,
            heading: 0,
            turn: None,
            points: 0,
        }
    }

    pub fn steer(&mut self, direction: u8) {
        if direction < 4 && direction % 2 != self.heading % 2 && self.turn.is_none() {
            self.turn = Some(direction);
        }
    }

    // 0 running, 1 collision, 2 cleared. Edges wrap on both axes.
    pub fn advance(&mut self) -> u8 {
        self.heading = self.turn.take().unwrap_or(self.heading);
        let (x, y) = (self.trail[0] % self.width, self.trail[0] / self.width);
        let next = match self.heading {
            0 => y * self.width + (x + 1) % self.width,
            1 => ((y + 1) % 7) * self.width + x,
            2 => y * self.width + (x + self.width - 1) % self.width,
            _ => ((y + 6) % 7) * self.width + x,
        };
        let picked = self.food[next];
        let kept = self.trail.len() - usize::from(picked == 0);
        if self.trail[..kept].contains(&next) {
            return 1;
        }
        self.trail.truncate(kept);
        self.trail.insert(0, next);
        self.points = self.points.saturating_add(picked);
        self.food[next] = 0;
        if self.food.iter().all(|&count| count == 0) {
            2
        } else {
            0
        }
    }
    pub fn trail(&self) -> Vec<usize> {
        self.trail.clone()
    }
    pub fn fruit(&self) -> Vec<u32> {
        self.food.clone()
    }
    pub fn points(&self) -> u32 {
        self.points
    }
    pub fn direction(&self) -> u8 {
        self.heading
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn eats_real_counts_and_grows_once() {
        let mut food = vec![0; 84];
        food[47] = 9;
        let mut game = CalendarSnake::new(food);
        game.steer(2);
        assert_eq!(game.direction(), 0);
        assert_eq!(game.advance(), 0);
        assert_eq!(game.advance(), 0);
        assert_eq!(game.advance(), 2);
        assert_eq!(game.points(), 9);
        assert_eq!(game.trail().len(), 4);
        assert_eq!(game.fruit()[47], 0);
    }
    #[test]
    fn wraps_and_hits_its_body() {
        let mut game = CalendarSnake::new(vec![0; 70]);
        game.trail = vec![9, 8, 7];
        assert_eq!(game.advance(), 0);
        assert_eq!(game.trail()[0], 0);
        game.steer(3);
        game.steer(2);
        assert_eq!(game.advance(), 0);
        assert_eq!(game.trail()[0], 60);
        game.trail = vec![21, 22, 12, 11, 10];
        assert_eq!(game.advance(), 1);
    }
}
